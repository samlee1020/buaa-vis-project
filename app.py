from pathlib import Path

from flask import Flask, jsonify, render_template, send_from_directory


BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "data" / "dashboard.json"
D3_FILE = BASE_DIR / "node_modules" / "d3" / "dist" / "d3.min.js"
HTML2CANVAS_FILE = (
    BASE_DIR / "node_modules" / "html2canvas" / "dist" / "html2canvas.min.js"
)

app = Flask(__name__)


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/dashboard")
def dashboard():
    if not DATA_FILE.exists():
        return (
            jsonify(
                {
                    "error": "缺少聚合数据",
                    "hint": "请确认部署包包含 data/dashboard.json",
                }
            ),
            503,
        )
    return send_from_directory(DATA_FILE.parent, DATA_FILE.name)


@app.get("/vendor/d3.min.js")
def d3_vendor():
    if not D3_FILE.exists():
        return (
            "D3 尚未安装。请在 project 目录运行 npm install。",
            503,
            {"Content-Type": "text/plain; charset=utf-8"},
        )
    return send_from_directory(D3_FILE.parent, D3_FILE.name)


@app.get("/vendor/html2canvas.min.js")
def html2canvas_vendor():
    if not HTML2CANVAS_FILE.exists():
        return (
            "html2canvas 尚未安装。请在 project 目录运行 npm install。",
            503,
            {"Content-Type": "text/plain; charset=utf-8"},
        )
    return send_from_directory(HTML2CANVAS_FILE.parent, HTML2CANVAS_FILE.name)


@app.get("/health")
def health():
    checks = {
        "data_ready": DATA_FILE.exists(),
        "d3_ready": D3_FILE.exists(),
        "html2canvas_ready": HTML2CANVAS_FILE.exists(),
    }
    healthy = all(checks.values())
    return jsonify({"status": "ok" if healthy else "unhealthy", **checks}), 200 if healthy else 503


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8000, debug=False)
