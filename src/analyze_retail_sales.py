"""Clean, analyze, and visualize the retail sales dataset."""

from pathlib import Path
from typing import BinaryIO

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt


PROJECT_ROOT = Path(__file__).resolve().parents[1]
RAW_DATA = PROJECT_ROOT / "data" / "raw" / "retail_sales.csv"
CLEAN_DATA = PROJECT_ROOT / "data" / "cleaned_retail_sales.csv"
SUMMARY_DIR = PROJECT_ROOT / "data" / "summaries"
CHART_DIR = PROJECT_ROOT / "output" / "charts"

COLORS = {
    "blue": "#2878B5",
    "orange": "#F39C12",
    "green": "#45A25A",
    "red": "#D9534F",
    "gray": "#6B7280",
}

REQUIRED_COLUMNS = {
    "Order ID",
    "Order Date",
    "Region",
    "State",
    "City",
    "Category",
    "Sub-Category",
    "Product",
    "Customer ID",
    "Segment",
    "Quantity",
    "Unit Price",
    "Discount",
    "Sales",
    "Cost",
    "Profit",
    "Payment Method",
    "Sales Channel",
}


def load_and_clean_data(path: Path | BinaryIO) -> pd.DataFrame:
    df = pd.read_csv(path)
    missing_columns = REQUIRED_COLUMNS.difference(df.columns)
    if missing_columns:
        missing = ", ".join(sorted(missing_columns))
        raise ValueError(f"CSV is missing required columns: {missing}")

    df["Order Date"] = pd.to_datetime(df["Order Date"], errors="coerce")
    df = df.dropna(subset=["Order Date", "Sales", "Profit"])

    numeric_columns = [
        "Quantity",
        "Unit Price",
        "Discount",
        "Sales",
        "Cost",
        "Profit",
    ]
    df[numeric_columns] = df[numeric_columns].apply(pd.to_numeric, errors="coerce")
    df = df.dropna(subset=numeric_columns)
    df = df[np.isfinite(df[numeric_columns]).all(axis=1)]
    df = df[(df["Quantity"] >= 1) & (df["Sales"] >= 0)]
    if df.empty:
        raise ValueError("CSV has no valid sales records after cleaning.")

    df["Year"] = df["Order Date"].dt.year
    df["Month"] = df["Order Date"].dt.month
    df["Month Name"] = df["Order Date"].dt.strftime("%b")
    df["YearMonth"] = df["Order Date"].dt.to_period("M").astype(str)
    df["Profit Margin"] = np.where(
        df["Sales"] != 0,
        df["Profit"] / df["Sales"],
        0,
    )
    df["Order Value"] = df["Sales"]
    df["Discount Band"] = pd.cut(
        df["Discount"],
        bins=[-0.01, 0, 0.10, 0.20, 1.01],
        labels=["No Discount", "0-10%", "10-20%", "20%+"],
        include_lowest=True,
    )
    return df


def write_dashboard_summaries(df: pd.DataFrame) -> None:
    SUMMARY_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(CLEAN_DATA, index=False)

    discount_performance = (
        df.groupby("Discount Band", observed=True, as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
    )
    discount_performance["Profit_Margin"] = np.where(
        discount_performance["Sales"] != 0,
        discount_performance["Profit"] / discount_performance["Sales"],
        0,
    )

    summaries = {
        "monthly_performance.csv": (
            df.groupby("YearMonth", as_index=False)
            .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Orders=("Order ID", "nunique"))
            .sort_values("YearMonth")
        ),
        "category_performance.csv": (
            df.groupby("Category", as_index=False)
            .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Units=("Quantity", "sum"))
        ),
        "region_performance.csv": (
            df.groupby(["Region", "State"], as_index=False)
            .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Orders=("Order ID", "nunique"))
        ),
        "segment_performance.csv": (
            df.groupby("Segment", as_index=False)
            .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Orders=("Order ID", "nunique"))
        ),
        "channel_performance.csv": (
            df.groupby("Sales Channel", as_index=False)
            .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Orders=("Order ID", "nunique"))
        ),
        "discount_performance.csv": discount_performance,
    }

    for filename, summary in summaries.items():
        summary.to_csv(SUMMARY_DIR / filename, index=False)


def save_charts(df: pd.DataFrame) -> None:
    CHART_DIR.mkdir(parents=True, exist_ok=True)
    plt.style.use("seaborn-v0_8-whitegrid")

    monthly = (
        df.groupby("YearMonth", as_index=False)
        .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
        .sort_values("YearMonth")
    )
    fig, ax = plt.subplots(figsize=(12, 6))
    ax.plot(monthly["YearMonth"], monthly["Sales"], marker="o", color=COLORS["blue"], linewidth=2, label="Sales")
    ax.plot(monthly["YearMonth"], monthly["Profit"], marker="o", color=COLORS["green"], linewidth=2, label="Profit")
    ax.set_title("Monthly Sales and Profit")
    ax.set_xlabel("Month")
    ax.set_ylabel("Amount ($)")
    ax.tick_params(axis="x", rotation=45)
    ax.legend()
    fig.tight_layout()
    fig.savefig(CHART_DIR / "monthly_sales_profit.png", dpi=150)
    plt.close(fig)

    category = df.groupby("Category")[["Sales", "Profit"]].sum().sort_values("Sales", ascending=True)
    fig, ax = plt.subplots(figsize=(9, 6))
    category.plot(kind="barh", ax=ax, color=[COLORS["blue"], COLORS["green"]])
    ax.set_title("Sales and Profit by Category")
    ax.set_xlabel("Amount ($)")
    ax.set_ylabel("")
    fig.tight_layout()
    fig.savefig(CHART_DIR / "category_performance.png", dpi=150)
    plt.close(fig)

    region = df.groupby("Region")[["Sales", "Profit"]].sum().sort_values("Sales", ascending=True)
    fig, ax = plt.subplots(figsize=(9, 6))
    region.plot(kind="barh", ax=ax, color=[COLORS["blue"], COLORS["green"]])
    ax.set_title("Sales and Profit by Region")
    ax.set_xlabel("Amount ($)")
    ax.set_ylabel("")
    fig.tight_layout()
    fig.savefig(CHART_DIR / "region_performance.png", dpi=150)
    plt.close(fig)

    discount = df.groupby("Discount Band", observed=True).agg(
        Sales=("Sales", "sum"),
        Profit=("Profit", "sum"),
        Margin=("Profit Margin", "mean"),
    ).reset_index()
    discount["Margin"] = np.where(
        discount["Sales"] != 0,
        discount["Profit"] / discount["Sales"],
        0,
    )
    fig, ax = plt.subplots(figsize=(9, 6))
    ax.bar(discount["Discount Band"].astype(str), discount["Margin"], color=COLORS["orange"])
    ax.axhline(0, color=COLORS["gray"], linewidth=1)
    ax.set_title("Average Profit Margin by Discount Band")
    ax.set_xlabel("Discount Band")
    ax.set_ylabel("Profit Margin")
    ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda value, _: f"{value:.0%}"))
    fig.tight_layout()
    fig.savefig(CHART_DIR / "discount_vs_profit.png", dpi=150)
    plt.close(fig)

    segment = df.groupby("Segment")["Sales"].sum().sort_values()
    fig, ax = plt.subplots(figsize=(8, 6))
    ax.pie(segment, labels=segment.index, autopct="%1.1f%%", startangle=90,
           colors=[COLORS["orange"], COLORS["blue"], COLORS["green"]])
    ax.set_title("Sales Share by Customer Segment")
    fig.tight_layout()
    fig.savefig(CHART_DIR / "segment_sales_share.png", dpi=150)
    plt.close(fig)

    channel = df.groupby("Sales Channel")["Sales"].sum().sort_values()
    fig, ax = plt.subplots(figsize=(8, 6))
    ax.pie(
        channel,
        labels=channel.index,
        autopct="%1.1f%%",
        startangle=90,
        colors=[COLORS["orange"], COLORS["blue"]],
    )
    ax.set_title("Sales Share by Sales Channel")
    fig.tight_layout()
    fig.savefig(CHART_DIR / "channel_sales_share.png", dpi=150)
    plt.close(fig)


def print_kpis(df: pd.DataFrame) -> None:
    total_sales = df["Sales"].sum()
    total_profit = df["Profit"].sum()
    margin = total_profit / total_sales if total_sales else 0
    order_count = df["Order ID"].nunique()
    average_order_value = total_sales / order_count if order_count else 0

    print("Retail Sales Analysis")
    print("-" * 24)
    print(f"Records: {len(df):,}")
    print(f"Orders: {order_count:,}")
    print(f"Total sales: ${total_sales:,.2f}")
    print(f"Total profit: ${total_profit:,.2f}")
    print(f"Profit margin: {margin:.2%}")
    print(f"Average order value: ${average_order_value:,.2f}")
    print(f"Units sold: {df['Quantity'].sum():,}")


def main() -> None:
    df = load_and_clean_data(RAW_DATA)
    write_dashboard_summaries(df)
    save_charts(df)
    print_kpis(df)
    print(f"Cleaned data: {CLEAN_DATA}")
    print(f"Charts: {CHART_DIR}")


if __name__ == "__main__":
    main()
