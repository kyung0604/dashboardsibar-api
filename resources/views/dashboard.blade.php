<!doctype html>
@php
  $assetBase = rtrim(request()->getBasePath(), '/') . '/assets/';
  $apiBase = rtrim(request()->getBaseUrl(), '/') . '/api/';
@endphp
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f1f4f6">
  <meta name="dashboard-asset-base" content="{{ $assetBase }}">
  <meta name="dashboard-api-base" content="{{ $apiBase }}">
  <title>Dashboard RSUD Sidoarjo Barat</title>
  <link rel="icon" href="{{ $assetBase }}rsud.png">
  <link rel="stylesheet" href="{{ $assetBase }}style.css?v=10">
  <script defer src="{{ $assetBase }}pdf-lib.min.js"></script>
  <script defer src="{{ $assetBase }}charts.js?v=10"></script>
  <script defer src="{{ $assetBase }}logos.js?v=10"></script>
  <script defer src="{{ $assetBase }}report.js?v=10"></script>
  <script defer src="{{ $assetBase }}period.js?v=10"></script>
  <script defer src="{{ $assetBase }}widgets.js?v=10"></script>
  <script defer src="{{ $assetBase }}coverage.js?v=10"></script>
  <script defer src="{{ $assetBase }}reports-live.js?v=10"></script>
  <script defer src="{{ $assetBase }}operational.js?v=12.3"></script>
  <script defer src="{{ $assetBase }}operational-visuals.js?v=12.3"></script>
  <script defer src="{{ $assetBase }}operational-admin.js?v=12.3"></script>
  <script defer src="{{ $assetBase }}satusehat.js?v=1.0"></script>
  <script defer src="{{ $assetBase }}app.js?v=12.4"></script>
  <link rel="stylesheet" href="{{ $assetBase }}operational.css?v=12.3">
  <link rel="stylesheet" href="{{ $assetBase }}operational-v12.css?v=12.3">
  <link rel="stylesheet" href="{{ $assetBase }}satusehat.css?v=1.0">
</head>
<body>
  <div id="app"></div>
  <dialog id="settings-dialog"></dialog>
  <div id="notice" role="status" aria-live="polite"></div>
  <noscript>Aktifkan JavaScript untuk membuka dashboard.</noscript>
</body>
</html>
