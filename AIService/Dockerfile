FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

ARG REQUIREMENTS_FILE=requirements.txt

COPY requirements.txt requirements-ml.txt requirements-onnx.txt ./
RUN pip install --no-cache-dir -r "${REQUIREMENTS_FILE}"

RUN useradd --create-home --shell /bin/bash appuser

COPY app ./app
COPY data ./data
COPY artifacts ./artifacts
COPY openapi.yaml ./openapi.yaml

RUN chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
