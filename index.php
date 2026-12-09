<?php
declare(strict_types=1);

// Entrypoint PHP utama: memastikan database SQL terinisialisasi lalu menyajikan index.html.
require_once __DIR__ . '/config/database.php';
Database::getConnection();

header('Content-Type: text/html; charset=utf-8');
readfile(__DIR__ . '/index.html');
