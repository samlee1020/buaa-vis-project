FROM node:22-alpine AS frontend

WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci


FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN addgroup --system app && adduser --system --ingroup app app

COPY requirements-runtime.txt ./
RUN pip install --no-cache-dir -r requirements-runtime.txt

COPY app.py ./
COPY templates ./templates
COPY static ./static
COPY data/dashboard.json ./data/dashboard.json
COPY --from=frontend /build/node_modules/d3/dist/d3.min.js ./node_modules/d3/dist/d3.min.js
COPY --from=frontend /build/node_modules/html2canvas/dist/html2canvas.min.js ./node_modules/html2canvas/dist/html2canvas.min.js

RUN chown -R app:app /app
USER app

EXPOSE 8000

CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "2", "--timeout", "60", "--access-logfile", "-", "--error-logfile", "-", "app:app"]
