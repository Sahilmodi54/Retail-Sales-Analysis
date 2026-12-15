from pathlib import Path

import pandas as pd

from src.analyze_retail_sales import (
    load_and_clean_data,
    write_dashboard_summaries,
)


def test_cleaned_data_has_valid_calculated_fields():
    project_root = Path(__file__).resolve().parents[1]
    df = load_and_clean_data(project_root / "data" / "raw" / "retail_sales.csv")

    assert len(df) > 0
    assert df["Order Date"].notna().all()
    assert (df["Sales"] >= 0).all()
    assert (df["Quantity"] >= 1).all()
    assert {"Year", "Month", "Profit Margin", "Discount Band"} <= set(df.columns)


def test_dashboard_summaries_include_channel_and_clean_data(tmp_path, monkeypatch):
    project_root = Path(__file__).resolve().parents[1]
    df = load_and_clean_data(project_root / "data" / "raw" / "retail_sales.csv")
    clean_data = tmp_path / "cleaned_retail_sales.csv"
    summary_dir = tmp_path / "summaries"

    monkeypatch.setattr(
        "src.analyze_retail_sales.CLEAN_DATA",
        clean_data,
    )
    monkeypatch.setattr(
        "src.analyze_retail_sales.SUMMARY_DIR",
        summary_dir,
    )

    write_dashboard_summaries(df)

    assert clean_data.exists()
    assert (summary_dir / "channel_performance.csv").exists()

    channel = pd.read_csv(summary_dir / "channel_performance.csv")
    assert set(channel["Sales Channel"]) == {"Online", "Store"}
