"""Create a deterministic, synthetic retail sales dataset."""

from pathlib import Path
import random

import pandas as pd


PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT_ROOT / "data" / "raw" / "retail_sales.csv"


PRODUCTS = {
    "Furniture": {
        "Chairs": ["ErgoTask Chair", "Executive Leather Chair", "Wooden Dining Chair"],
        "Tables": ["Conference Table", "Standing Desk", "Cafe Table"],
        "Bookcases": ["5-Shelf Bookcase", "Corner Storage Unit", "Glass Front Shelf"],
    },
    "Office Supplies": {
        "Binders": ["Heavy Duty Binder", "Economy View Binder", "Presentation Binder"],
        "Paper": ["A4 Copy Paper", "Premium Multipurpose Paper", "Recycled Copy Paper"],
        "Storage": ["File Storage Box", "Desktop Organizer", "Locking File Cabinet"],
    },
    "Technology": {
        "Phones": ["Business Smartphone", "Cordless Desk Phone", "Smart Conference Phone"],
        "Accessories": ["Wireless Mouse", "USB-C Dock", "Mechanical Keyboard"],
        "Copiers": ["All-in-One Copier", "Laser Office Printer", "High-Speed Scanner"],
    },
}

REGIONS = {
    "West": [("California", "Los Angeles"), ("California", "San Francisco"), ("Washington", "Seattle")],
    "Central": [("Texas", "Dallas"), ("Illinois", "Chicago"), ("Colorado", "Denver")],
    "East": [("New York", "New York"), ("Pennsylvania", "Philadelphia"), ("Virginia", "Richmond")],
    "South": [("Florida", "Miami"), ("Georgia", "Atlanta"), ("North Carolina", "Charlotte")],
}


def generate_dataset(row_count: int = 5000) -> pd.DataFrame:
    random.seed(2408)
    rows = []
    discount_choices = [0.00, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30]
    channels = ["Online", "Store"]
    segments = ["Consumer", "Corporate", "Home Office"]
    payments = ["Credit Card", "Debit Card", "Cash", "Digital Wallet"]

    start = pd.Timestamp("2024-01-01")
    end = pd.Timestamp("2025-12-31")
    date_range = (end - start).days

    for index in range(1, row_count + 1):
        order_date = start + pd.Timedelta(days=random.randint(0, date_range))
        region = random.choice(list(REGIONS))
        state, city = random.choice(REGIONS[region])
        category = random.choice(list(PRODUCTS))
        subcategory = random.choice(list(PRODUCTS[category]))
        product = random.choice(PRODUCTS[category][subcategory])

        quantity = random.choices(range(1, 8), weights=[20, 19, 17, 15, 12, 9, 8])[0]
        if category == "Technology":
            base_price = random.uniform(180, 950)
        elif category == "Furniture":
            base_price = random.uniform(90, 650)
        else:
            base_price = random.uniform(8, 180)

        discount = random.choices(discount_choices, weights=[28, 16, 18, 14, 12, 8, 4])[0]
        unit_price = round(base_price, 2)
        sales = round(unit_price * quantity * (1 - discount), 2)
        cost_ratio = random.uniform(0.58, 0.78)
        if discount >= 0.20:
            cost_ratio += 0.03
        cost = round(sales * cost_ratio, 2)
        profit = round(sales - cost, 2)

        rows.append({
            "Order ID": f"ORD-{100000 + index}",
            "Order Date": order_date.strftime("%Y-%m-%d"),
            "Region": region,
            "State": state,
            "City": city,
            "Category": category,
            "Sub-Category": subcategory,
            "Product": product,
            "Customer ID": f"CUST-{random.randint(1000, 1499)}",
            "Segment": random.choice(segments),
            "Quantity": quantity,
            "Unit Price": unit_price,
            "Discount": discount,
            "Sales": sales,
            "Cost": cost,
            "Profit": profit,
            "Payment Method": random.choice(payments),
            "Sales Channel": random.choices(channels, weights=[58, 42])[0],
        })

    return pd.DataFrame(rows)


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    generate_dataset().to_csv(OUTPUT, index=False)
    print(f"Created {OUTPUT}")


if __name__ == "__main__":
    main()
