# VYGO translation service (OPUS-MT, CPU). Works on Docker hosts and Hugging Face Spaces (Docker SDK).
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/models \
    HOST=0.0.0.0 \
    PORT=7860

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu

# Download both models at build time so the container starts without network access to the model hub.
RUN python -c "from transformers import MarianMTModel, MarianTokenizer; \
[(MarianTokenizer.from_pretrained(m), MarianMTModel.from_pretrained(m)) for m in ('Helsinki-NLP/opus-mt-vi-en', 'Helsinki-NLP/opus-mt-en-vi')]"

COPY app.py .
# Hugging Face Spaces runs containers as a non-root user.
RUN useradd --create-home --uid 1000 app && chown -R app /app
USER app

EXPOSE 7860
CMD ["python", "app.py"]
