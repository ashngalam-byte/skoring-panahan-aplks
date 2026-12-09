<?php
declare(strict_types=1);

// Vercel entry point: serves the main page and connects the database first.
require_once dirname(__DIR__) . '/config/database.php';
Database::getConnection();

header('Content-Type: text/html; charset=utf-8');
readfile(dirname(__DIR__) . '/index.html');
