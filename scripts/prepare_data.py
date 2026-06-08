from __future__ import annotations

import json
import math
import re
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler


PROJECT_DIR = Path(__file__).resolve().parents[1]
SOURCE_FILE = PROJECT_DIR / "JobWanted.xlsx"
OUTPUT_FILE = PROJECT_DIR / "data" / "dashboard.json"

K_PATTERN = re.compile(
    r"^\s*(?P<low>\d+(?:\.\d+)?)\s*-\s*(?P<high>\d+(?:\.\d+)?)K"
    r"(?:·(?P<months>\d+)薪)?\s*$"
)
YUAN_PATTERN = re.compile(
    r"^\s*(?P<low>\d+(?:\.\d+)?)\s*-\s*(?P<high>\d+(?:\.\d+)?)元/"
    r"(?P<unit>月|天|时|周)\s*$"
)


def finite(value, digits=3):
    if value is None or not np.isfinite(value):
        return None
    return round(float(value), digits)


def parse_salary(value: str) -> tuple[float, float, str]:
    text = str(value).strip()
    match = K_PATTERN.fullmatch(text)
    if match:
        low = float(match.group("low"))
        high = float(match.group("high"))
        months = int(match.group("months") or 12)
        monthly = (low + high) / 2
        annual = monthly * months
        salary_type = "K月薪（含额外薪数）" if match.group("months") else "K月薪"
    else:
        match = YUAN_PATTERN.fullmatch(text)
        if not match:
            if text == "面议":
                return np.nan, np.nan, "面议"
            if "元/单" in text:
                return np.nan, np.nan, "计件"
            return np.nan, np.nan, "其他/无法换算"

        low = float(match.group("low"))
        high = float(match.group("high"))
        midpoint = (low + high) / 2
        unit = match.group("unit")
        if unit == "月":
            monthly = midpoint / 1000
        elif unit == "天":
            monthly = midpoint * 21.75 / 1000
        elif unit == "时":
            monthly = midpoint * 8 * 21.75 / 1000
        else:
            monthly = midpoint * 52 / 12 / 1000
        annual = monthly * 12
        salary_type = f"元/{unit}"

    if low > high or monthly <= 0 or monthly > 300 or annual > 3600:
        return np.nan, np.nan, "异常/已剔除"
    return monthly, annual, salary_type


def downsample_rank(counter: Counter, max_points=420):
    values = np.array(sorted(counter.values(), reverse=True), dtype=float)
    if len(values) <= max_points:
        indexes = np.arange(len(values))
    else:
        indexes = np.unique(
            np.geomspace(1, len(values), num=max_points).astype(int) - 1
        )
    return [
        {"rank": int(index + 1), "count": int(values[index])}
        for index in indexes
    ]


def quantile_summary(values: pd.Series):
    clean = values.dropna()
    if clean.empty:
        return {"n": 0, "q1": None, "median": None, "q3": None}
    return {
        "n": int(clean.size),
        "q1": finite(clean.quantile(0.25)),
        "median": finite(clean.median()),
        "q3": finite(clean.quantile(0.75)),
    }


def category_salary(df: pd.DataFrame, column: str):
    rows = []
    for code, group in df.groupby(column, sort=False):
        summary = quantile_summary(group["salary_monthly_k"])
        rows.append(
            {
                "code": str(code),
                "count": int(len(group)),
                **summary,
            }
        )
    return sorted(rows, key=lambda item: item["count"], reverse=True)


def normalized_entropy(series: pd.Series):
    counts = series.value_counts().to_numpy(dtype=float)
    if len(counts) <= 1:
        return 0.0
    probabilities = counts / counts.sum()
    entropy = -(probabilities * np.log(probabilities)).sum()
    return float(entropy / np.log(len(counts)))


def top_composition(series: pd.Series, keys: list[str]):
    counts = series.value_counts()
    total = max(int(counts.sum()), 1)
    return [
        {"code": key, "share": finite(counts.get(key, 0) / total, 4)}
        for key in keys
    ]


def numpy_kmeans(matrix: np.ndarray, cluster_count: int, seed: int, iterations=100):
    """Small deterministic K-Means implementation to avoid Windows MKL probing issues."""
    rng = np.random.default_rng(seed)
    centers = [matrix[rng.integers(len(matrix))]]
    for _ in range(1, cluster_count):
        distances = np.min(
            np.stack(
                [np.sum((matrix - center) ** 2, axis=1) for center in centers],
                axis=1,
            ),
            axis=1,
        )
        if distances.sum() == 0:
            centers.append(matrix[rng.integers(len(matrix))])
        else:
            centers.append(matrix[rng.choice(len(matrix), p=distances / distances.sum())])
    centers = np.asarray(centers)

    labels = np.zeros(len(matrix), dtype=int)
    for _ in range(iterations):
        distances = np.stack(
            [np.sum((matrix - center) ** 2, axis=1) for center in centers],
            axis=1,
        )
        new_labels = np.argmin(distances, axis=1)
        if np.array_equal(labels, new_labels):
            break
        labels = new_labels
        new_centers = []
        for cluster in range(cluster_count):
            members = matrix[labels == cluster]
            new_centers.append(
                members.mean(axis=0)
                if len(members)
                else matrix[rng.integers(len(matrix))]
            )
        centers = np.asarray(new_centers)
    return labels


def group_profiles(
    df: pd.DataFrame,
    dimension: str,
    experience_keys: list[str],
    education_keys: list[str],
):
    profiles = []
    grouped = df.groupby(dimension, sort=False)
    for code, group in grouped:
        salary = group["salary_monthly_k"].dropna()
        job_counts = group["job_title"].value_counts()
        company_counts = group["company"].value_counts()
        profiles.append(
            {
                "code": str(code),
                "count": int(len(group)),
                "salary_n": int(salary.size),
                "median_salary": finite(salary.median()) if not salary.empty else None,
                "salary_q1": finite(salary.quantile(0.25)) if not salary.empty else None,
                "salary_q3": finite(salary.quantile(0.75)) if not salary.empty else None,
                "salary_iqr": finite(
                    salary.quantile(0.75) - salary.quantile(0.25)
                )
                if not salary.empty
                else None,
                "salary_coverage": finite(salary.size / len(group), 4),
                "unique_jobs": int(group["job_title"].nunique()),
                "unique_companies": int(group["company"].nunique()),
                "job_diversity": finite(normalized_entropy(group["job_title"]), 4),
                "top_job_share": finite(job_counts.iloc[0] / len(group), 4),
                "top_company_share": finite(company_counts.iloc[0] / len(group), 4),
                "experience": top_composition(group["experience"], experience_keys),
                "education": top_composition(group["education"], education_keys),
                "top_jobs": [
                    {"code": str(key), "count": int(value)}
                    for key, value in job_counts.head(5).items()
                ],
            }
        )
    return profiles


def add_clusters(
    profiles: list[dict],
    experience_keys: list[str],
    education_keys: list[str],
    seed: int = 42,
):
    valid = [
        profile
        for profile in profiles
        if profile["count"] >= 50 and profile["median_salary"] is not None
    ]
    if len(valid) < 5:
        return profiles, []

    feature_rows = []
    for profile in valid:
        row = [
            math.log1p(profile["count"]),
            profile["median_salary"],
            profile["salary_iqr"] or 0,
            math.log1p(profile["unique_jobs"]),
            math.log1p(profile["unique_companies"]),
            profile["job_diversity"],
            profile["top_job_share"],
        ]
        exp_map = {item["code"]: item["share"] for item in profile["experience"]}
        edu_map = {item["code"]: item["share"] for item in profile["education"]}
        row.extend(exp_map.get(key, 0) for key in experience_keys)
        row.extend(edu_map.get(key, 0) for key in education_keys)
        feature_rows.append(row)

    matrix = StandardScaler().fit_transform(np.asarray(feature_rows, dtype=float))
    projected = PCA(n_components=2, random_state=seed).fit_transform(matrix)
    cluster_count = 4 if len(valid) >= 20 else 3
    clusters = numpy_kmeans(matrix, cluster_count, seed)

    by_cluster = Counter(int(value) for value in clusters)
    for profile, point, cluster in zip(valid, projected, clusters):
        profile["pca_x"] = finite(point[0], 4)
        profile["pca_y"] = finite(point[1], 4)
        profile["cluster"] = int(cluster)

    summaries = []
    for cluster in sorted(by_cluster):
        members = [p for p in valid if p["cluster"] == cluster]
        median_count = float(np.median([p["count"] for p in members]))
        median_salary = float(np.median([p["median_salary"] for p in members]))
        median_diversity = float(np.median([p["job_diversity"] for p in members]))
        representative = min(
            members,
            key=lambda p: abs(math.log1p(p["count"]) - math.log1p(median_count))
            + abs(p["median_salary"] - median_salary) / max(median_salary, 1)
            + abs(p["job_diversity"] - median_diversity),
        )
        summaries.append(
            {
                "cluster": cluster,
                "size": len(members),
                "median_count": finite(median_count, 1),
                "median_salary": finite(median_salary),
                "median_diversity": finite(median_diversity, 4),
                "representative": representative["code"],
            }
        )
    return profiles, summaries


def histogram(values: pd.Series, bins=34):
    clean = values.dropna()
    display_max = float(clean.quantile(0.99))
    clipped = clean[clean <= display_max]
    counts, edges = np.histogram(clipped, bins=bins, range=(0, display_max))
    rows = [
        {
            "x0": finite(edges[index]),
            "x1": finite(edges[index + 1]),
            "count": int(counts[index]),
        }
        for index in range(len(counts))
    ]
    return {
        "bins": rows,
        "display_max": finite(display_max),
        "overflow": int((clean > display_max).sum()),
    }


def top_share(counter: Counter, fraction: float):
    counts = sorted(counter.values(), reverse=True)
    top_n = max(1, math.ceil(len(counts) * fraction))
    return sum(counts[:top_n]) / sum(counts)


def main():
    if not SOURCE_FILE.exists():
        raise FileNotFoundError(
            f"找不到数据文件：{SOURCE_FILE}\n"
            "请将 JobWanted.xlsx 放在项目根目录后重新运行。"
        )

    print(f"读取数据：{SOURCE_FILE}")
    df = pd.read_excel(SOURCE_FILE, sheet_name="second_data", dtype=str)
    df = df.fillna("").apply(lambda column: column.str.strip())
    source_rows = len(df)
    duplicate_rows = int(df.duplicated().sum())
    df = df.drop_duplicates().reset_index(drop=True)

    print("解析薪资...")
    parsed = df["salary"].map(parse_salary)
    df[["salary_monthly_k", "salary_annual_k", "salary_type"]] = pd.DataFrame(
        parsed.tolist(), index=df.index
    )

    experience_counts = Counter(df["experience"])
    education_counts = Counter(df["education"])
    experience_keys = [key for key, count in experience_counts.most_common(7)]
    education_keys = [key for key, count in education_counts.most_common(7)]

    print("计算城市和行业画像...")
    city_profiles = group_profiles(
        df, "city", experience_keys, education_keys
    )
    industry_profiles = group_profiles(
        df, "company_type", experience_keys, education_keys
    )
    city_profiles, city_clusters = add_clusters(
        city_profiles, experience_keys, education_keys
    )
    industry_profiles, industry_clusters = add_clusters(
        industry_profiles, experience_keys, education_keys
    )

    job_counter = Counter(df["job_title"])
    company_counter = Counter(df["company"])
    salary_clean = df["salary_monthly_k"].dropna()
    salary_type_counts = Counter(df["salary_type"])

    overview = {
        "source_rows": source_rows,
        "rows": int(len(df)),
        "duplicate_rows": duplicate_rows,
        "jobs": int(df["job_title"].nunique()),
        "companies": int(df["company"].nunique()),
        "cities": int(df["city"].nunique()),
        "industries": int(df["company_type"].nunique()),
        "salary_valid": int(salary_clean.size),
        "salary_coverage": finite(salary_clean.size / len(df), 4),
        "salary_median": finite(salary_clean.median()),
        "salary_q1": finite(salary_clean.quantile(0.25)),
        "salary_q3": finite(salary_clean.quantile(0.75)),
        "job_singleton_share": finite(
            sum(value == 1 for value in job_counter.values()) / len(job_counter),
            4,
        ),
        "company_singleton_share": finite(
            sum(value == 1 for value in company_counter.values())
            / len(company_counter),
            4,
        ),
        "top_1pct_job_share": finite(top_share(job_counter, 0.01), 4),
    }

    payload = {
        "meta": {
            "title": "职数镜像",
            "subtitle": "匿名招聘市场的结构差异与薪资模式",
            "salary_unit": "千元/月",
            "experience_keys": experience_keys,
            "education_keys": education_keys,
            "notes": [
                "城市、行业、职位、经验和学历均为匿名代码。",
                "月薪口径：K 月薪取区间中点；日薪按 21.75 天/月；时薪按 8 小时/天；周薪按 52 周/年换算。",
                "无法可靠换算的面议和计件薪资不进入薪资统计。",
                "PCA 坐标用于展示多变量结构，不代表真实地理距离。",
            ],
        },
        "overview": overview,
        "rank_curves": {
            "job": downsample_rank(job_counter),
            "company": downsample_rank(company_counter),
        },
        "salary": {
            "histogram": histogram(df["salary_monthly_k"]),
            "types": [
                {"type": key, "count": int(value)}
                for key, value in salary_type_counts.most_common()
            ],
            "experience": category_salary(df, "experience"),
            "education": category_salary(df, "education"),
            "cross": {
                "experiences": experience_keys,
                "educations": education_keys,
                "matrix": [
                    [finite(df[(df["experience"] == exp) & (df["education"] == edu)]["salary_monthly_k"].median(), 2)
                     for edu in education_keys]
                    for exp in experience_keys
                ]
            },
        },
        "dimensions": {
            "city": {
                "label": "城市代码",
                "profiles": city_profiles,
                "clusters": city_clusters,
            },
            "industry": {
                "label": "行业代码",
                "profiles": industry_profiles,
                "clusters": industry_clusters,
            },
        },
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_mb = OUTPUT_FILE.stat().st_size / 1024 / 1024
    print(
        f"完成：{OUTPUT_FILE} ({size_mb:.2f} MB)，"
        f"{len(city_profiles)} 个城市，{len(industry_profiles)} 个行业。"
    )


if __name__ == "__main__":
    main()
