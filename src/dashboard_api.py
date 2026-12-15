"""Loopback-only API for the local retail dashboard."""

from datetime import date
from io import BytesIO
import os
from pathlib import Path
from urllib.parse import unquote

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.analyze_retail_sales import RAW_DATA, load_and_clean_data
from src.rag_assistant import LocalModelUnavailableError, answer_question


MAX_UPLOAD_BYTES = 25 * 1024 * 1024
ALLOWED_CHARTS = {"monthly", "category", "region", "discount", "segments", "channels"}
CHART_COLORS = ["#6e63f6", "#21a67a", "#f0a83a", "#e36c83", "#4d9de0"]

app = FastAPI(title="Retail Insights API", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:19006",
        "http://127.0.0.1:19006",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-File-Name"],
)

active_data = load_and_clean_data(RAW_DATA)
active_source = "Bundled synthetic sample"


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    region: str | None = None
    category: str | None = None
    segment: str | None = None


def _filtered_data(
    region: str | None = None,
    category: str | None = None,
    segment: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> pd.DataFrame:
    data = active_data
    if region:
        data = data[data["Region"] == region]
    if category:
        data = data[data["Category"] == category]
    if segment:
        data = data[data["Segment"] == segment]
    if start_date:
        data = data[data["Order Date"].dt.date >= start_date]
    if end_date:
        data = data[data["Order Date"].dt.date <= end_date]
    return data


def _require_rows(data: pd.DataFrame) -> None:
    if data.empty:
        raise HTTPException(status_code=404, detail="No sales records match these filters.")


def _dashboard_payload(data: pd.DataFrame) -> dict[str, object]:
    total_sales = float(data["Sales"].sum())
    total_profit = float(data["Profit"].sum())
    order_count = int(data["Order ID"].nunique())
    monthly = (
        data.groupby("YearMonth", as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
        .sort_values("YearMonth")
    )
    categories = (
        data.groupby("Category", as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
        .sort_values("Sales", ascending=False)
    )
    regions = (
        data.groupby("Region", as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
        .sort_values("Sales", ascending=False)
    )
    discounts = (
        data.groupby("Discount Band", observed=True, as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
    )
    discounts["Profit Margin"] = np.where(
        discounts["Sales"] != 0,
        discounts["Profit"] / discounts["Sales"],
        0,
    )
    return {
        "source": active_source,
        "records": int(len(data)),
        "date_range": {
            "start": data["Order Date"].min().date().isoformat(),
            "end": data["Order Date"].max().date().isoformat(),
        },
        "kpis": {
            "sales": total_sales,
            "profit": total_profit,
            "margin": total_profit / total_sales if total_sales else 0,
            "orders": order_count,
            "average_order_value": total_sales / order_count if order_count else 0,
            "units": int(data["Quantity"].sum()),
        },
        "monthly": monthly.to_dict(orient="records"),
        "categories": categories.to_dict(orient="records"),
        "regions": regions.to_dict(orient="records"),
        "discounts": discounts.to_dict(orient="records"),
        "filters": {
            "regions": sorted(active_data["Region"].dropna().unique().tolist()),
            "categories": sorted(active_data["Category"].dropna().unique().tolist()),
            "segments": sorted(active_data["Segment"].dropna().unique().tolist()),
        },
    }


@app.get("/api/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "records": int(len(active_data)),
        "source": active_source,
        "chat_mode": (
            "Local RAG with Ollama"
            if os.environ.get("OLLAMA_MODEL", "").strip()
            else "Local RAG with verified analytics"
        ),
    }


@app.get("/api/dashboard")
def dashboard(
    region: str | None = None,
    category: str | None = None,
    segment: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> dict[str, object]:
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="Start date must be on or before end date.")
    data = _filtered_data(region, category, segment, start_date, end_date)
    _require_rows(data)
    return _dashboard_payload(data)


@app.post("/api/upload")
async def upload_csv(request: Request) -> dict[str, object]:
    global active_data, active_source

    filename = unquote(request.headers.get("x-file-name", ""))
    if not filename or Path(filename).suffix.lower() != ".csv":
        raise HTTPException(status_code=415, detail="Choose a CSV file.")
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            declared_size = int(content_length)
        except ValueError as error:
            raise HTTPException(status_code=400, detail="Invalid content length.") from error
        if declared_size > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="CSV exceeds the 25 MB upload limit.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="CSV exceeds the 25 MB upload limit.")
        content.extend(chunk)
    try:
        cleaned = load_and_clean_data(BytesIO(content))
    except (UnicodeDecodeError, pd.errors.ParserError, ValueError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    active_data = cleaned
    active_source = f"Uploaded: {Path(filename).name}"
    return {
        "message": "CSV validated and loaded in memory. It was not saved to disk.",
        "records": int(len(cleaned)),
        "source": active_source,
    }


@app.get("/api/charts/{chart_name}")
def chart(
    chart_name: str,
    region: str | None = None,
    category: str | None = None,
    segment: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> Response:
    if chart_name not in ALLOWED_CHARTS:
        raise HTTPException(status_code=404, detail="Unknown chart.")
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="Start date must be on or before end date.")
    data = _filtered_data(region, category, segment, start_date, end_date)
    _require_rows(data)

    sns.set_theme(style="whitegrid", context="notebook")
    fig, ax = plt.subplots(figsize=(8, 3.2), layout="constrained")
    try:
        if chart_name == "monthly":
            grouped = (
                data.groupby("YearMonth", as_index=False)
                .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
                .sort_values("YearMonth")
                .melt(id_vars="YearMonth", var_name="Measure", value_name="Amount")
            )
            sns.lineplot(
                data=grouped,
                x="YearMonth",
                y="Amount",
                hue="Measure",
                marker="o",
                palette=CHART_COLORS[:2],
                ax=ax,
            )
            ax.tick_params(axis="x", rotation=35)
            ax.set(xlabel=None, ylabel="Amount ($)", title="Sales & profit over time")
        elif chart_name in {"category", "region"}:
            column = "Category" if chart_name == "category" else "Region"
            grouped = data.groupby(column, as_index=False).agg(
                Sales=("Sales", "sum"),
                Profit=("Profit", "sum"),
            )
            grouped = grouped.melt(id_vars=column, var_name="Measure", value_name="Amount")
            sns.barplot(
                data=grouped,
                y=column,
                x="Amount",
                hue="Measure",
                palette=CHART_COLORS[:2],
                ax=ax,
            )
            ax.set(xlabel="Amount ($)", ylabel=None, title=f"Sales & profit by {column.lower()}")
        elif chart_name == "discount":
            grouped = (
                data.groupby("Discount Band", observed=True, as_index=False)
                .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
            )
            grouped["Profit Margin"] = np.where(
                grouped["Sales"] != 0,
                grouped["Profit"] / grouped["Sales"],
                0,
            )
            sns.barplot(
                data=grouped,
                x="Discount Band",
                y="Profit Margin",
                color=CHART_COLORS[2],
                ax=ax,
            )
            ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda value, _: f"{value:.0%}"))
            ax.set(xlabel=None, ylabel="Profit margin", title="Profit margin by discount")
        else:
            column = "Segment" if chart_name == "segments" else "Sales Channel"
            grouped = (
                data.groupby(column, as_index=False)
                .agg(Sales=("Sales", "sum"))
                .sort_values("Sales", ascending=False)
            )
            sns.barplot(
                data=grouped,
                x="Sales",
                y=column,
                color=CHART_COLORS[0],
                ax=ax,
            )
            ax.set(xlabel="Sales ($)", ylabel=None, title=f"Sales by {column.lower()}")

        image = BytesIO()
        fig.savefig(image, format="png", dpi=150, facecolor="white")
        return Response(content=image.getvalue(), media_type="image/png")
    finally:
        plt.close(fig)


@app.post("/api/chat")
def chat(request: ChatRequest) -> dict[str, object]:
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a question about the dataset.")
    data = _filtered_data(request.region, request.category, request.segment)
    _require_rows(data)
    try:
        return answer_question(question, data)
    except LocalModelUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


WEB_BUILD = Path(__file__).resolve().parents[1] / "web" / "dist"
if (WEB_BUILD / "index.html").is_file():
    app.mount("/", StaticFiles(directory=WEB_BUILD, html=True), name="web")
