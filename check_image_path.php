<?php
$conn = new mysqli('localhost', 'root', '', 'makanapa');
if ($conn->connect_error) {
    echo 'DB Error: ' . $conn->connect_error;
    exit;
}

echo "=== Checking Offers with Image Paths ===" . PHP_EOL . PHP_EOL;

$result = $conn->query('SELECT id, seller_name, food_name, image_path FROM offers ORDER BY created_at DESC LIMIT 5');
$offers = $result->fetch_all(MYSQLI_ASSOC);

if (empty($offers)) {
    echo "No offers found in database";
} else {
    foreach ($offers as $offer) {
        echo "Offer ID: " . $offer['id'] . PHP_EOL;
        echo "  Seller: " . $offer['seller_name'] . PHP_EOL;
        echo "  Food: " . $offer['food_name'] . PHP_EOL;
        echo "  Image Path: " . ($offer['image_path'] ?? 'NULL - MISSING!') . PHP_EOL;
        echo "---" . PHP_EOL;
    }
}

$conn->close();
?>
