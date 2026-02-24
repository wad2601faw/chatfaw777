<?php
// Get latest request_id from database and fetch its offers
$conn = new mysqli('localhost', 'root', '', 'makanapa');
if ($conn->connect_error) {
    echo 'DB Error: ' . $conn->connect_error;
    exit;
}

// Get latest request ID
$result = $conn->query('SELECT id FROM requests ORDER BY id DESC LIMIT 1');
if ($row = $result->fetch_assoc()) {
    $request_id = $row['id'];
    echo "Latest Request ID: " . $request_id . PHP_EOL . PHP_EOL;
    
    // Get offers for this request
    $offers_result = $conn->query("SELECT id, seller_name, food_name, image_path FROM offers WHERE request_id = $request_id ORDER BY created_at DESC");
    $offers = $offers_result->fetch_all(MYSQLI_ASSOC);
    
    echo "=== Offers for Request #$request_id ===" . PHP_EOL;
    if (empty($offers)) {
        echo "No offers found";
    } else {
        foreach ($offers as $offer) {
            echo "Offer #" . $offer['id'] . ": " . $offer['food_name'] . PHP_EOL;
            echo "  Image Path: '" . ($offer['image_path'] ?? 'NULL') . "'" . PHP_EOL;
        }
    }
} else {
    echo "No requests found in database";
}

$conn->close();
?>
