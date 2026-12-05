FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend ./backend
COPY frontend ./frontend
COPY tools ./tools
# Сжимаем тяжёлые статические файлы один раз при сборке: geography.js
# отдаётся готовым .gz вместо сжатия на каждый запрос.
RUN python tools/bundle.py frontend/atlas && python tools/precompress.py frontend
ENV PORT=80
CMD ["sh","-c","exec uvicorn main:app --app-dir backend --host 0.0.0.0 --port ${PORT}"]
