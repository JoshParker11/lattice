# Serves Telugu Isle over http (ES modules don't load from file://) and opens it in the browser.
param([int]$Port = 8125)
Set-Location $PSScriptRoot
Start-Process "http://localhost:$Port/"
python serve.py $Port
