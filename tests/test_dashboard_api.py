from asyncio import run
from pathlib import Path

import pandas as pd
from httpx import ASGITransport, AsyncClient

from src import dashboard_api
from src.analyze_retail_sales import load_and_clean_data


def _request(method, path, **kwargs):
    async def send():
        async with AsyncClient(
            transport=ASGITransport(app=dashboard_api.app),
            base_url="http://testserver",
        ) as client:
            return await client.request(method, path, **kwargs)

    return run(send())


def _sample_data():
    project_root = Path(__file__).resolve().parents[1]
    data = load_and_clean_data(project_root / "data" / "raw" / "retail_sales.csv")
    return data.head(60).copy()


def test_dashboard_returns_metrics_and_filter_options(monkeypatch):
    sample = _sample_data()
    monkeypatch.setattr(dashboard_api, "active_data", sample)
    monkeypatch.setattr(dashboard_api, "active_source", "test data")

    response = _request("GET", "/api/dashboard")

    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "test data"
    assert body["records"] == len(sample)
    assert body["kpis"]["sales"] == sample["Sales"].sum()
    assert set(body["filters"]["regions"]) == set(sample["Region"].unique())


def test_chart_endpoint_returns_seaborn_png(monkeypatch):
    monkeypatch.setattr(dashboard_api, "active_data", _sample_data())

    response = _request("GET", "/api/charts/monthly")

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content.startswith(b"\x89PNG\r\n\x1a\n")


def test_chat_retrieves_context_and_calculates_region_leader(monkeypatch):
    sample = _sample_data()
    monkeypatch.setattr(dashboard_api, "active_data", sample)
    expected_region = sample.groupby("Region")["Sales"].sum().idxmax()

    response = _request(
        "POST",
        "/api/chat",
        json={"question": "Which region has the most sales?"},
    )

    assert response.status_code == 200
    body = response.json()
    assert expected_region in body["answer"]
    assert body["sources"]
    assert body["mode"] == "local-rag"


def test_chat_scopes_numeric_answer_to_requested_year():
    project_root = Path(__file__).resolve().parents[1]
    data = load_and_clean_data(project_root / "data" / "raw" / "retail_sales.csv")
    data_2025 = data[data["Year"] == 2025]
    expected_region = data_2025.groupby("Region")["Sales"].sum().idxmax()

    response = _request(
        "POST",
        "/api/chat",
        json={"question": "Which region has the most sales in 2025?"},
    )

    assert response.status_code == 200
    assert expected_region in response.json()["answer"]
    assert "in 2025" in response.json()["answer"]


def test_chat_uses_retrieved_metric_definition():
    response = _request(
        "POST",
        "/api/chat",
        json={"question": "How is profit margin calculated?"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "total Profit divided by total Sales" in body["answer"]
    assert body["result"]["source"] == "metric definitions"
    assert any(source["source"] == "metric definitions" for source in body["sources"])


def test_upload_rejects_csv_missing_required_columns_without_replacing_data(monkeypatch):
    original = _sample_data()
    monkeypatch.setattr(dashboard_api, "active_data", original)
    response = _request(
        "POST",
        "/api/upload",
        content=b"unrelated\nvalue\n",
        headers={"content-type": "text/csv", "x-file-name": "incomplete.csv"},
    )

    assert response.status_code == 400
    assert "missing required columns" in response.json()["detail"]
    pd.testing.assert_frame_equal(dashboard_api.active_data, original)


def test_upload_loads_valid_csv_without_saving_it(monkeypatch):
    sample = _sample_data()
    monkeypatch.setattr(dashboard_api, "active_data", sample.head(2))
    payload = sample.to_csv(index=False).encode("utf-8")

    response = _request(
        "POST",
        "/api/upload",
        content=payload,
        headers={"content-type": "text/csv", "x-file-name": "private.csv"},
    )

    assert response.status_code == 200
    assert response.json()["records"] == len(sample)
    assert response.json()["message"].endswith("It was not saved to disk.")
    assert dashboard_api.active_source == "Uploaded: private.csv"


def test_upload_enforces_payload_limit_without_replacing_data(monkeypatch):
    original = _sample_data()
    monkeypatch.setattr(dashboard_api, "active_data", original)
    monkeypatch.setattr(dashboard_api, "MAX_UPLOAD_BYTES", 4)

    response = _request(
        "POST",
        "/api/upload",
        content=b"too large",
        headers={"content-type": "text/csv", "x-file-name": "large.csv"},
    )

    assert response.status_code == 413
    pd.testing.assert_frame_equal(dashboard_api.active_data, original)
