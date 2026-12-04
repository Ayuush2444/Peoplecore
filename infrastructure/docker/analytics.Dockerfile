FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY services/payroll/runtime-requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY services/analytics /app/services/analytics
USER 10001:10001
EXPOSE 8318
CMD ["python","-m","uvicorn","services.analytics.main:app","--host","0.0.0.0","--port","8318"]

