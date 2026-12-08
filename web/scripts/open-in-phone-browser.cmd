@echo off
setlocal EnableExtensions
if not defined CURSOR_PHONE_NODE set "CURSOR_PHONE_NODE=node"
"%CURSOR_PHONE_NODE%" "%~dp0open-in-phone-browser.mjs" %*
