#!/usr/bin/env python3
"""
evaluate_ir.py
Framework Evaluasi Kinerja Information Retrieval Madani Infosphere.
Memvalidasi efektivitas pencarian berbasis TF-IDF, Cosine Similarity, dan Hybrid Scoring
berdasarkan metrik standar Information Retrieval:
  - Precision@5 (P@5)
  - Recall@5 (R@5)
  - F1-Score@5 (F1@5)
  - Average Precision (AP) & Mean Average Precision (MAP)
  - Reciprocal Rank (RR) & Mean Reciprocal Rank (MRR)
  - Confusion Matrix (TP, FP, TN, FN) pada batas Top-5
  - Komparasi Terhadap Pencarian Standar SQL LIKE

Penggunaan:
  python evaluate_ir.py --queries ir_test_queries.csv --ground-truth ir_ground_truth.csv
"""

import os
import sys
import csv
import json
import time
import math
import argparse
from pathlib import Path
from typing import Dict, List, Any, Optional, Tuple

# Menambahkan parent directory ke sys.path untuk impor internal
SCRIPT_DIR = Path(__file__).resolve().parent
SERVICE_DIR = SCRIPT_DIR.parent
ROOT_DIR = SERVICE_DIR.parent
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

# Coba impor dependensi visualisasi (opsional, graceful fallback jika belum terpasang)
try:
    import matplotlib
    matplotlib.use("Agg")  # Non-interactive backend
    import matplotlib.pyplot as plt
    import numpy as np
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False

try:
    import urllib.request
    import urllib.error
except ImportError:
    pass

from app.db import get_db_cursor


def load_queries(csv_path: Path) -> List[Dict[str, str]]:
    """Membaca daftar kueri evaluasi dari berkas CSV."""
    if not csv_path.exists():
        raise FileNotFoundError(f"Berkas kueri tidak ditemukan: {csv_path}")

    queries = []
    with open(csv_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            queries.append({
                "query_id": row["query_id"].strip(),
                "query": row["query"].strip(),
                "category": row.get("category", "").strip(),
                "information_need": row.get("information_need", "").strip(),
                "rationale": row.get("rationale", "").strip(),
            })
    return queries


def load_ground_truth(csv_path: Path) -> Dict[str, Dict[int, int]]:
    """
    Membaca ground truth penilaian relevansi independen dari berkas CSV.
    Struktur: { query_id: { document_id: is_relevant (0 atau 1) } }
    """
    if not csv_path.exists():
        raise FileNotFoundError(f"Berkas ground truth tidak ditemukan: {csv_path}")

    gt_data: Dict[str, Dict[int, int]] = {}
    total_unjudged = 0

    with open(csv_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            qid = row["query_id"].strip()
            doc_id = int(row["document_id"])
            val_raw = row["is_relevant"].strip()

            if qid not in gt_data:
                gt_data[qid] = {}

            if val_raw == "":
                total_unjudged += 1
                continue

            try:
                rel = int(val_raw)
                gt_data[qid][doc_id] = 1 if rel > 0 else 0
            except ValueError:
                total_unjudged += 1

    if total_unjudged > 0:
        print(f"[PERINGATAN] Terdeteksi {total_unjudged} entri ground truth yang belum diisi nilainya (kosong).")

    return gt_data


def execute_search_api(query: str, endpoint: str, limit: int = 5) -> Tuple[List[Dict[str, Any]], float, Optional[str]]:
    """
    Memanggil endpoint Search Service FastAPI secara aktual via HTTP POST.
    Mengembalikan: (items, latency_ms, error_message)
    """
    payload = json.dumps({
        "query": query,
        "page": 1,
        "limit": limit
    }).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={"Content-Type": "application/json"}
    )

    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            latency_ms = (time.perf_counter() - t0) * 1000.0
            if resp.status != 200:
                return [], latency_ms, f"HTTP {resp.status}"
            raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            payload_data = data.get("data") or {}
            items = payload_data.get("items") or []
            return items, latency_ms, None
    except Exception as exc:
        latency_ms = (time.perf_counter() - t0) * 1000.0
        return [], latency_ms, str(exc)


def execute_sql_like_search(query: str, limit: int = 5) -> Tuple[List[Dict[str, Any]], float]:
    """
    Mengeksekusi kueri fallback SQL LIKE murni langsung ke database MariaDB
    sebagai baseline pembanding yang aman tanpa mematikan layanan produksi.
    """
    t0 = time.perf_counter()
    like_param = f"%{query.strip()}%"

    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        sql = """
            SELECT d.document_id, d.title, d.description, d.created_at
            FROM documents d
            WHERE d.deleted_at IS NULL
              AND (d.title LIKE %s OR d.description LIKE %s)
            ORDER BY d.created_at DESC, d.document_id DESC
            LIMIT %s
        """
        cursor.execute(sql, (like_param, like_param, limit))
        rows = cursor.fetchall() or []

    latency_ms = (time.perf_counter() - t0) * 1000.0
    return rows, latency_ms


def calculate_query_metrics(
    retrieved_items: List[Dict[str, Any]],
    query_ground_truth: Dict[int, int],
    all_corpus_doc_ids: List[int],
    k: int = 5
) -> Dict[str, Any]:
    """
    Menghitung metrik IR formal untuk satu kueri berdasarkan hasil Top-k dan ground truth:
      - Precision@k
      - Recall@k
      - F1-Score@k
      - Average Precision (AP)
      - Reciprocal Rank (RR)
      - Confusion Matrix: TP, FP, TN, FN
    """
    # 1. Dokumen relevan aktual berdasarkan Ground Truth
    actual_relevant_ids = set([did for did, rel in query_ground_truth.items() if rel == 1])
    total_actual_relevant = len(actual_relevant_ids)

    # 2. Dokumen yang dikembalikan di Top-k
    top_k_items = retrieved_items[:k]
    retrieved_ids = [item["document_id"] for item in top_k_items]
    retrieved_set = set(retrieved_ids)

    # 3. Hitung True Positive di Top-k
    tp_ids = [did for did in retrieved_ids if did in actual_relevant_ids]
    tp_count = len(tp_ids)
    fp_count = len([did for did in retrieved_ids if did not in actual_relevant_ids])

    # 4. Precision@k
    # Proporsi dokumen relevan di antara k dokumen yang dikembalikan
    precision_k = tp_count / float(k)

    # 5. Recall@k
    # Proporsi dokumen relevan yang ditemukan terhadap total dokumen relevan
    if total_actual_relevant > 0:
        recall_k = tp_count / float(total_actual_relevant)
        recall_defined = True
    else:
        # Jika ground truth tidak memiliki dokumen relevan (kueri negatif)
        recall_k = 0.0
        recall_defined = False

    # 6. F1-Score@k
    if precision_k + recall_k > 0:
        f1_k = 2.0 * (precision_k * recall_k) / (precision_k + recall_k)
    else:
        f1_k = 0.0

    # 7. Reciprocal Rank (RR)
    # 1 / rank dari dokumen relevan pertama yang ditemukan
    rr = 0.0
    rank_first = None
    for idx, did in enumerate(retrieved_ids):
        if did in actual_relevant_ids:
            rank_first = idx + 1
            rr = 1.0 / rank_first
            break

    # 8. Average Precision (AP@k)
    ap_sum = 0.0
    running_tp = 0
    for idx, did in enumerate(retrieved_ids):
        if did in actual_relevant_ids:
            running_tp += 1
            prec_at_i = running_tp / float(idx + 1)
            ap_sum += prec_at_i

    ap = (ap_sum / float(total_actual_relevant)) if total_actual_relevant > 0 else 0.0

    # 9. Confusion Matrix pada batas Top-k
    # Seluruh dokumen di korpus diklasifikasikan ke dalam 4 kuadran
    corpus_set = set(all_corpus_doc_ids)
    fn_count = len([did for did in actual_relevant_ids if did not in retrieved_set])
    actual_non_relevant_ids = [did for did in corpus_set if did not in actual_relevant_ids]
    tn_count = len([did for did in actual_non_relevant_ids if did not in retrieved_set])

    return {
        "k": k,
        "total_actual_relevant": total_actual_relevant,
        "retrieved_count": len(retrieved_ids),
        "tp": tp_count,
        "fp": fp_count,
        "fn": fn_count,
        "tn": tn_count,
        "precision": round(precision_k, 4),
        "recall": round(recall_k, 4),
        "recall_defined": recall_defined,
        "f1": round(f1_k, 4),
        "first_rank": rank_first,
        "reciprocal_rank": round(rr, 4),
        "average_precision": round(ap, 4),
        "retrieved_ids": retrieved_ids,
    }


def generate_visualizations(
    results: List[Dict[str, Any]],
    macro_metrics: Dict[str, float],
    total_cm: Dict[str, int],
    output_dir: Path
):
    """Menghasilkan grafik visualisasi beresolusi tinggi menggunakan Matplotlib."""
    if not HAS_MATPLOTLIB:
        print("[VISUALISASI] Matplotlib tidak ditemukan. Lewati pembuatan grafik PNG.")
        print("Untuk mengaktifkan visualisasi otomatis, jalankan: pip install matplotlib")
        return

    output_dir.mkdir(parents=True, exist_ok=True)

    # 1. Grafik Bar Perbandingan Precision@5, Recall@5, dan F1-Score@5
    q_labels = [r["query_id"] for r in results] + ["RATA-RATA"]
    p_vals = [r["ir_metrics"]["precision"] for r in results] + [macro_metrics["mean_precision"]]
    r_vals = [r["ir_metrics"]["recall"] for r in results] + [macro_metrics["mean_recall"]]
    f_vals = [r["ir_metrics"]["f1"] for r in results] + [macro_metrics["mean_f1"]]

    x = np.arange(len(q_labels))
    width = 0.25

    plt.figure(figsize=(14, 6), dpi=300)
    plt.bar(x - width, p_vals, width, label="Precision@5", color="#2b6cb0")
    plt.bar(x, r_vals, width, label="Recall@5", color="#2f855a")
    plt.bar(x + width, f_vals, width, label="F1-Score@5", color="#c53030")

    plt.title("Evaluasi Kinerja Information Retrieval per Kueri (Top-5)", fontsize=14, fontweight="bold", pad=15)
    plt.xlabel("ID Kueri Pengujian", fontsize=11, labelpad=10)
    plt.ylabel("Nilai Metrik", fontsize=11, labelpad=10)
    plt.xticks(x, q_labels, rotation=45, ha="right", fontsize=9)
    plt.ylim(0.0, 1.1)
    plt.grid(axis="y", linestyle="--", alpha=0.5)
    plt.legend(loc="upper right", frameon=True)
    plt.tight_layout()

    bar_path = output_dir / "ir_metrics_barchart.png"
    plt.savefig(bar_path)
    plt.close()
    print(f"[VISUALISASI] Berhasil menyimpan barchart: {bar_path.resolve()}")

    # 2. Confusion Matrix Heatmap
    cm_matrix = np.array([
        [total_cm["tp"], total_cm["fn"]],
        [total_cm["fp"], total_cm["tn"]]
    ])
    total_instances = sum(total_cm.values())

    plt.figure(figsize=(7, 6), dpi=300)
    plt.imshow(cm_matrix, interpolation="nearest", cmap="Blues")
    plt.title("Aggregated Confusion Matrix (Batas Top-5)", fontsize=13, fontweight="bold", pad=15)
    plt.colorbar()

    classes = ["Relevan", "Tidak Relevan"]
    tick_marks = np.arange(len(classes))
    plt.xticks(tick_marks, classes, fontsize=10)
    plt.yticks(tick_marks, classes, fontsize=10)
    plt.xlabel("Aktual (Ground Truth)", fontsize=11, labelpad=10)
    plt.ylabel("Prediksi Sistem (Top-5)", fontsize=11, labelpad=10)

    # Anotasi teks di dalam cell heatmap
    thresh = cm_matrix.max() / 2.0
    labels_grid = [
        [f"TP\n{total_cm['tp']}\n({total_cm['tp']/total_instances*100:.1f}%)",
         f"FN\n{total_cm['fn']}\n({total_cm['fn']/total_instances*100:.1f}%)"],
        [f"FP\n{total_cm['fp']}\n({total_cm['fp']/total_instances*100:.1f}%)",
         f"TN\n{total_cm['tn']}\n({total_cm['tn']/total_instances*100:.1f}%)"]
    ]

    for i in range(2):
        for j in range(2):
            plt.text(
                j, i, labels_grid[i][j],
                ha="center", va="center",
                color="white" if cm_matrix[i, j] > thresh else "black",
                fontsize=11, fontweight="bold"
            )

    plt.tight_layout()
    cm_path = output_dir / "ir_confusion_matrix_heatmap.png"
    plt.savefig(cm_path)
    plt.close()
    print(f"[VISUALISASI] Berhasil menyimpan heatmap confusion matrix: {cm_path.resolve()}")

    # 3. Grafik Reciprocal Rank dan AP per Kueri
    ap_vals = [r["ir_metrics"]["average_precision"] for r in results]
    rr_vals = [r["ir_metrics"]["reciprocal_rank"] for r in results]
    q_short_labels = [r["query_id"] for r in results]

    x2 = np.arange(len(q_short_labels))
    plt.figure(figsize=(12, 5), dpi=300)
    plt.plot(x2, ap_vals, marker="o", color="#4c51bf", linewidth=2, label="Average Precision (AP)")
    plt.plot(x2, rr_vals, marker="s", color="#dd6b20", linewidth=2, linestyle="-.", label="Reciprocal Rank (RR)")
    plt.axhline(macro_metrics["map"], color="#4c51bf", linestyle=":", label=f"MAP: {macro_metrics['map']:.4f}")
    plt.axhline(macro_metrics["mrr"], color="#dd6b20", linestyle="--", label=f"MRR: {macro_metrics['mrr']:.4f}")

    plt.title("Kualitas Pemeringkatan: Average Precision & Reciprocal Rank per Kueri", fontsize=13, fontweight="bold", pad=15)
    plt.xlabel("ID Kueri", fontsize=11, labelpad=10)
    plt.ylabel("Nilai Skor", fontsize=11, labelpad=10)
    plt.xticks(x2, q_short_labels, fontsize=10)
    plt.ylim(0.0, 1.1)
    plt.grid(True, linestyle="--", alpha=0.5)
    plt.legend(loc="lower right", frameon=True)
    plt.tight_layout()

    rank_path = output_dir / "ir_ranking_quality_chart.png"
    plt.savefig(rank_path)
    plt.close()
    print(f"[VISUALISASI] Berhasil menyimpan grafik pemeringkatan: {rank_path.resolve()}")


def main():
    parser = argparse.ArgumentParser(description="Framework Evaluasi Kinerja IR Madani Infosphere")
    parser.add_argument("--queries", default="ir_test_queries.csv", help="Jalur berkas ir_test_queries.csv")
    parser.add_argument("--ground-truth", default="ir_ground_truth.csv", help="Jalur berkas ir_ground_truth.csv")
    parser.add_argument("--output-dir", default="search-service/reports", help="Direktori hasil laporan dan visualisasi")
    parser.add_argument("--endpoint", default="http://127.0.0.1:8000/api/search", help="Endpoint Search Service")
    parser.add_argument("--compare-sql", action="store_true", help="Bandingkan dengan hasil pencarian SQL LIKE")
    args = parser.parse_args()

    # Resolusi path
    queries_path = Path(args.queries)
    if not queries_path.exists():
        queries_path = ROOT_DIR / args.queries
    if not queries_path.exists():
        queries_path = ROOT_DIR / "search-service" / "data" / args.queries

    gt_path = Path(args.ground_truth)
    if not gt_path.exists():
        gt_path = ROOT_DIR / args.ground_truth
    if not gt_path.exists():
        gt_path = ROOT_DIR / "search-service" / "data" / args.ground_truth
    if not gt_path.exists():
        gt_path = ROOT_DIR / "ir_ground_truth_template.csv"

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    print("=" * 75)
    print("FRAMEWORK EVALUASI INFORMATION RETRIEVAL (IR) — MADANI INFOSPHERE")
    print(f"Berkas Kueri        : {queries_path}")
    print(f"Berkas Ground Truth : {gt_path}")
    print(f"Search Endpoint     : {args.endpoint}")
    print(f"Direktori Output    : {output_dir.resolve()}")
    print("=" * 75)

    # 1. Muat Kueri & Ground Truth
    queries = load_queries(queries_path)
    print(f"[OK] Memuat {len(queries)} kueri evaluasi.")

    if not gt_path.exists():
        print(f"[ERROR] Berkas ground truth {gt_path} tidak ditemukan!")
        sys.exit(1)

    gt_data = load_ground_truth(gt_path)

    # 2. Ambil seluruh ID dokumen aktif dari database korpus
    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        cursor.execute("SELECT document_id FROM documents WHERE deleted_at IS NULL ORDER BY document_id ASC")
        all_corpus_doc_ids = [r["document_id"] for r in cursor.fetchall() or []]
    print(f"[OK] Korpus aktif memiliki {len(all_corpus_doc_ids)} dokumen.")

    # 3. Eksekusi Pengujian per Kueri
    eval_results = []
    total_cm = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}

    print("\nMenjalankan evaluasi kueri...")
    for q in queries:
        qid = q["query_id"]
        q_text = q["query"]
        q_gt = gt_data.get(qid, {})

        # Panggil endpoint pencarian IR aktual
        items, latency_ms, error = execute_search_api(q_text, args.endpoint, limit=5)
        if error:
            print(f"  [ERROR] Kueri {qid} ('{q_text}') gagal: {error}")

        # Hitung metrik IR
        metrics = calculate_query_metrics(items, q_gt, all_corpus_doc_ids, k=5)

        total_cm["tp"] += metrics["tp"]
        total_cm["fp"] += metrics["fp"]
        total_cm["tn"] += metrics["tn"]
        total_cm["fn"] += metrics["fn"]

        res_entry = {
            "query_id": qid,
            "query": q_text,
            "category": q["category"],
            "latency_ms": round(latency_ms, 2),
            "error": error,
            "ir_metrics": metrics,
        }

        # Jalankan komparasi SQL LIKE jika diaktifkan
        if args.compare_sql:
            sql_items, sql_lat = execute_sql_like_search(q_text, limit=5)
            sql_metrics = calculate_query_metrics(sql_items, q_gt, all_corpus_doc_ids, k=5)
            res_entry["sql_metrics"] = sql_metrics
            res_entry["sql_latency_ms"] = round(sql_lat, 2)

        eval_results.append(res_entry)
        print(f"  {qid:3s} | Q: {q_text:25s} | P@5: {metrics['precision']:.2f} | R@5: {metrics['recall']:.2f} | F1: {metrics['f1']:.2f} | AP: {metrics['average_precision']:.2f} | RR: {metrics['reciprocal_rank']:.2f} ({latency_ms:.1f} ms)")

    # 4. Kalkulasi Rata-Rata Makro (Macro-Averaging)
    valid_p = [r["ir_metrics"]["precision"] for r in eval_results]
    valid_r = [r["ir_metrics"]["recall"] for r in eval_results if r["ir_metrics"]["recall_defined"]]
    valid_f1 = [r["ir_metrics"]["f1"] for r in eval_results if r["ir_metrics"]["recall_defined"]]
    valid_ap = [r["ir_metrics"]["average_precision"] for r in eval_results if r["ir_metrics"]["recall_defined"]]
    valid_rr = [r["ir_metrics"]["reciprocal_rank"] for r in eval_results]

    macro_metrics = {
        "mean_precision": round(sum(valid_p) / len(valid_p), 4) if valid_p else 0.0,
        "mean_recall": round(sum(valid_r) / len(valid_r), 4) if valid_r else 0.0,
        "mean_f1": round(sum(valid_f1) / len(valid_f1), 4) if valid_f1 else 0.0,
        "map": round(sum(valid_ap) / len(valid_ap), 4) if valid_ap else 0.0,
        "mrr": round(sum(valid_rr) / len(valid_rr), 4) if valid_rr else 0.0,
    }

    print("\n" + "=" * 55)
    print("HASIL RATA-RATA MAKRO (MACRO-AVERAGE METRICS)")
    print(f"Mean Precision@5 (P@5) : {macro_metrics['mean_precision']:.4f}")
    print(f"Mean Recall@5 (R@5)    : {macro_metrics['mean_recall']:.4f}")
    print(f"Mean F1-Score@5 (F1@5) : {macro_metrics['mean_f1']:.4f}")
    print(f"Mean Average Precision : {macro_metrics['map']:.4f}")
    print(f"Mean Reciprocal Rank   : {macro_metrics['mrr']:.4f}")
    print("=" * 55)

    # 5. Tulis Hasil ke CSV
    csv_out = output_dir / "ir_evaluation_results.csv"
    with open(csv_out, "w", newline="", encoding="utf-8") as f:
        fields = [
            "query_id", "query", "category", "latency_ms", "actual_relevant",
            "top5_retrieved", "tp", "fp", "fn", "tn",
            "precision_at_5", "recall_at_5", "f1_at_5", "ap", "rr"
        ]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for r in eval_results:
            m = r["ir_metrics"]
            writer.writerow({
                "query_id": r["query_id"],
                "query": r["query"],
                "category": r["category"],
                "latency_ms": r["latency_ms"],
                "actual_relevant": m["total_actual_relevant"],
                "top5_retrieved": m["retrieved_count"],
                "tp": m["tp"],
                "fp": m["fp"],
                "fn": m["fn"],
                "tn": m["tn"],
                "precision_at_5": m["precision"],
                "recall_at_5": m["recall"],
                "f1_at_5": m["f1"],
                "ap": m["average_precision"],
                "rr": m["reciprocal_rank"],
            })
    print(f"[OK] Menyimpan hasil CSV ke: {csv_out.resolve()}")

    # 6. Tulis Confusion Matrix ke CSV
    cm_csv_out = output_dir / "ir_confusion_matrix.csv"
    with open(cm_csv_out, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["Metric", "Predicted_Positive (Top-5)", "Predicted_Negative (Non-Top-5)"])
        writer.writerow(["Actual_Positive (Ground Truth 1)", total_cm["tp"], total_cm["fn"]])
        writer.writerow(["Actual_Negative (Ground Truth 0)", total_cm["fp"], total_cm["tn"]])
    print(f"[OK] Menyimpan matriks kontingensi ke: {cm_csv_out.resolve()}")

    # 7. Buat Visualisasi Grafik PNG
    generate_visualizations(eval_results, macro_metrics, total_cm, output_dir)

    # 8. Buat Laporan Markdown
    md_out = output_dir / "ir_evaluation_summary.md"
    with open(md_out, "w", encoding="utf-8") as f:
        f.write("# Ringkasan Evaluasi Kinerja Information Retrieval Madani Infosphere\n\n")
        f.write(f"- Tanggal Evaluasi: {time.strftime('%Y-%m-%d %H:%M:%S')}\n")
        f.write(f"- Jumlah Kueri Uji: {len(eval_results)}\n")
        f.write(f"- Ukuran Korpus: {len(all_corpus_doc_ids)} dokumen aktif\n\n")

        f.write("## 1. Rata-Rata Metrik Keseluruhan\n\n")
        f.write("| Metrik Evaluasi | Nilai Rata-Rata | Keterangan Akademis |\n")
        f.write("| :--- | :---: | :--- |\n")
        f.write(f"| **Precision@5** | **{macro_metrics['mean_precision']:.4f}** | Proporsi dokumen relevan di 5 hasil teratas |\n")
        f.write(f"| **Recall@5** | **{macro_metrics['mean_recall']:.4f}** | Proporsi dokumen relevan yang terjaring dari seluruh ground truth |\n")
        f.write(f"| **F1-Score@5** | **{macro_metrics['mean_f1']:.4f}** | Keseimbangan harmonik antara presisi dan kelengkapan |\n")
        f.write(f"| **Mean Average Precision (MAP)** | **{macro_metrics['map']:.4f}** | Kualitas pemeringkatan dokumen relevan lintas seluruh peringkat |\n")
        f.write(f"| **Mean Reciprocal Rank (MRR)** | **{macro_metrics['mrr']:.4f}** | Rata-rata inversi peringkat dokumen relevan pertama |\n\n")

        f.write("## 2. Tabel Hasil Lengkap per Kueri\n\n")
        f.write("| Query ID | Kueri | Kategori | Relevan Aktual | TP | FP | FN | TN | P@5 | R@5 | F1@5 | AP | RR | Latensi |\n")
        f.write("| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n")
        for r in eval_results:
            m = r["ir_metrics"]
            f.write(f"| {r['query_id']} | {r['query']} | {r['category']} | {m['total_actual_relevant']} | {m['tp']} | {m['fp']} | {m['fn']} | {m['tn']} | {m['precision']:.2f} | {m['recall']:.2f} | {m['f1']:.2f} | {m['average_precision']:.2f} | {m['reciprocal_rank']:.2f} | {r['latency_ms']:.1f} ms |\n")

        f.write("\n## 3. Matriks Kontingensi Agregat (Confusion Matrix Top-5)\n\n")
        f.write("| Kondisi Riil \\ Prediksi | Prediksi Relevan (Top-5) | Prediksi Tidak Relevan (Bukan Top-5) |\n")
        f.write("| :--- | :---: | :---: |\n")
        f.write(f"| **Aktual Relevan (GT = 1)** | **True Positive (TP) = {total_cm['tp']}** | **False Negative (FN) = {total_cm['fn']}** |\n")
        f.write(f"| **Aktual Tidak Relevan (GT = 0)** | **False Positive (FP) = {total_cm['fp']}** | **True Negative (TN) = {total_cm['tn']}** |\n\n")

        if args.compare_sql:
            f.write("## 4. Komparasi Terhadap Pencarian Standar SQL LIKE\n\n")
            f.write("| Metrik Evaluasi | Search Service (TF-IDF & Cosine) | Baseline SQL LIKE | Selisih Mutlak |\n")
            f.write("| :--- | :---: | :---: | :---: |\n")
            sql_p = [r["sql_metrics"]["precision"] for r in eval_results]
            sql_r = [r["sql_metrics"]["recall"] for r in eval_results if r["sql_metrics"]["recall_defined"]]
            sql_f1 = [r["sql_metrics"]["f1"] for r in eval_results if r["sql_metrics"]["recall_defined"]]
            mean_sql_p = sum(sql_p)/len(sql_p) if sql_p else 0
            mean_sql_r = sum(sql_r)/len(sql_r) if sql_r else 0
            mean_sql_f1 = sum(sql_f1)/len(sql_f1) if sql_f1 else 0

            f.write(f"| **Mean Precision@5** | **{macro_metrics['mean_precision']:.4f}** | {mean_sql_p:.4f} | {macro_metrics['mean_precision'] - mean_sql_p:+.4f} |\n")
            f.write(f"| **Mean Recall@5** | **{macro_metrics['mean_recall']:.4f}** | {mean_sql_r:.4f} | {macro_metrics['mean_recall'] - mean_sql_r:+.4f} |\n")
            f.write(f"| **Mean F1-Score@5** | **{macro_metrics['mean_f1']:.4f}** | {mean_sql_f1:.4f} | {macro_metrics['mean_f1'] - mean_sql_f1:+.4f} |\n")

    print(f"[OK] Menyimpan ringkasan Markdown ke: {md_out.resolve()}")
    print("\nEvaluasi selesai dengan sukses.")


if __name__ == "__main__":
    main()
