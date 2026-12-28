@echo off
echo ====================================================
echo  Starting AgriConnect Platform (Backend + Frontend)
echo ====================================================
cd backend
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
echo Starting server on http://localhost:5000...
start http://localhost:5000
node server.js
pause
