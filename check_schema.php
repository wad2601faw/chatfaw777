<?php
$conn = new mysqli('localhost', 'root', '', 'makanapa');
if ($conn->connect_error) {
    echo 'DB Error: ' . $conn->connect_error;
    exit;
}

echo "=== Offers Table Structure ===" . PHP_EOL . PHP_EOL;

$result = $conn->query('DESCRIBE offers');
$columns = $result->fetch_all(MYSQLI_ASSOC);

foreach ($columns as $col) {
    echo $col['Field'] . " | Type: " . $col['Type'] . " | Null: " . $col['Null'] . PHP_EOL;
}

$conn->close();
?>
