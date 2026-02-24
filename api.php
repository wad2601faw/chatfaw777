<?php
ini_set('display_errors', 1);
error_reporting(E_ALL);

header('Content-Type: application/json');

// Load .env configuration if exists, otherwise use defaults
$env_file = __DIR__ . '/.env';
$db_host = 'localhost';
$db_user = 'root';
$db_pass = '';
$db_name = 'makanapa';

if (file_exists($env_file)) {
    $lines = file($env_file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        if (strpos($line, '=') && !str_starts_with($line, '#')) {
            [$key, $value] = explode('=', $line, 2);
            $key = trim($key);
            $value = trim($value);
            if ($key === 'DB_HOST') $db_host = $value;
            if ($key === 'DB_USER') $db_user = $value;
            if ($key === 'DB_PASS') $db_pass = $value;
            if ($key === 'DB_NAME') $db_name = $value;
        }
    }
}

$conn = new mysqli($db_host, $db_user, $db_pass, $db_name);

// Check connection
if ($conn->connect_error) {
    die(json_encode(['error' => 'Database connection failed: ' . $conn->connect_error]));
}

$action = $_REQUEST['action'] ?? '';

// Create uploads directory if it doesn't exist
$uploads_dir = __DIR__ . '/uploads/food_images';
if (!is_dir($uploads_dir)) {
    mkdir($uploads_dir, 0755, true);
}

// 🔥 Auto-clean old requests (12 hours)
$conn->query("
    DELETE FROM requests
    WHERE created_at < NOW() - INTERVAL 12 HOUR
");

/* =========================
   CREATE REQUEST
========================= */
if ($action === 'create_request') {
    $desc = $_POST['description'] ?? '';
    
    if (!$desc || strlen(trim($desc)) === 0) {
        echo json_encode(['error' => 'Description cannot be empty']);
        exit;
    }
    
    $stmt = $conn->prepare("INSERT INTO requests (description) VALUES (?)");
    $stmt->bind_param("s", $desc);
    
    if ($stmt->execute()) {
        echo json_encode(['request_id' => $stmt->insert_id]);
    } else {
        echo json_encode(['error' => 'Failed to create request']);
    }
    $stmt->close();
    exit;
}

/* =========================
   GET REQUESTS (SELLER)
========================= */
if ($action === 'get_requests') {
    $res = $conn->query("
        SELECT id, description, created_at
        FROM requests
        ORDER BY created_at DESC
    ");
    echo json_encode($res->fetch_all(MYSQLI_ASSOC));
    exit;
}

/* =========================
   ADD OFFER
========================= */
if ($action === 'add_offer') {
    $request_id = isset($_POST['request_id']) ? (int)$_POST['request_id'] : 0;
    $seller_name = $_POST['seller_name'] ?? '';
    $food_name = $_POST['food_name'] ?? '';
    $price = isset($_POST['price']) ? (int)$_POST['price'] : 0;
    $contact = $_POST['contact'] ?? '';
    $seller_lat = isset($_POST['seller_lat']) ? (float)$_POST['seller_lat'] : 0.0;
    $seller_lng = isset($_POST['seller_lng']) ? (float)$_POST['seller_lng'] : 0.0;
    $seller_address = $_POST['seller_address'] ?? '';
    
    // Validate inputs
    if (!$request_id || !$seller_name || !$food_name || !$price || !$contact) {
        echo json_encode(['error' => 'Missing required fields']);
        exit;
    }

    if (!$seller_lat || !$seller_lng || !$seller_address) {
        echo json_encode(['error' => 'Location information is required']);
        exit;
    }

    // Handle image upload
    $image_path = null;
    error_log("ADD_OFFER: File info: " . json_encode($_FILES));
    
    if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
        $tmp_name = $_FILES['image']['tmp_name'];
        $file_name = $_FILES['image']['name'];
        $file_size = $_FILES['image']['size'];
        
        error_log("ADD_OFFER: File temp: $tmp_name, name: $file_name, size: $file_size");
        
        // Validate file
        if ($file_size > 5 * 1024 * 1024) { // 5MB limit
            echo json_encode(['error' => 'Image too large (max 5MB)']);
            exit;
        }
        
        $allowed_types = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime_type = finfo_file($finfo, $tmp_name);
        finfo_close($finfo);
        
        error_log("ADD_OFFER: MIME type: $mime_type");
        
        if (!in_array($mime_type, $allowed_types)) {
            echo json_encode(['error' => 'Invalid image format. Use JPG, PNG, GIF, or WebP']);
            exit;
        }
        
        // Generate unique filename
        $ext = pathinfo($file_name, PATHINFO_EXTENSION);
        $new_filename = 'food_' . time() . '_' . uniqid() . '.' . $ext;
        $upload_path = $uploads_dir . '/' . $new_filename;
        
        error_log("ADD_OFFER: Upload path: $upload_path");
        
        if (move_uploaded_file($tmp_name, $upload_path)) {
            $image_path = 'uploads/food_images/' . $new_filename;
            error_log("ADD_OFFER: Upload SUCCESS - image_path set to: $image_path");
        } else {
            error_log("ADD_OFFER: Upload FAILED - move_uploaded_file returned false");
            echo json_encode(['error' => 'Failed to upload image']);
            exit;
        }
    } else {
        error_log("ADD_OFFER: No file or upload error: " . ($_FILES['image']['error'] ?? 'NO_FILE'));
        echo json_encode(['error' => 'Image upload is required']);
        exit;
    }
    
    // Debug logging BEFORE insert
    error_log("ADD_OFFER DEBUG: request_id=$request_id, seller=$seller_name, food=$food_name, price=$price, contact=$contact");
    error_log("ADD_OFFER DEBUG: image_path='$image_path', lat=$seller_lat, lng=$seller_lng, address=$seller_address");
    
    // Use direct query with proper escaping instead of prepared statement to avoid bind_param issues
    $escaped_seller = $conn->real_escape_string($seller_name);
    $escaped_food = $conn->real_escape_string($food_name);
    $escaped_contact = $conn->real_escape_string($contact);
    $escaped_image = $conn->real_escape_string($image_path);
    $escaped_address = $conn->real_escape_string($seller_address);
    
    $insert_query = "
        INSERT INTO offers 
        (request_id, seller_name, food_name, price, contact, image_path, seller_lat, seller_lng, seller_address)
        VALUES 
        ($request_id, '$escaped_seller', '$escaped_food', $price, '$escaped_contact', '$escaped_image', $seller_lat, $seller_lng, '$escaped_address')
    ";
    
    error_log("ADD_OFFER: Insert query = " . $insert_query);
    
    if (!$conn->query($insert_query)) {
        error_log("ADD_OFFER: Query FAILED: " . $conn->error);
        echo json_encode(['error' => 'Failed to add offer: ' . $conn->error]);
        exit;
    }
    
    $insert_id = $conn->insert_id;
    error_log("ADD_OFFER: Insert SUCCESS - offer_id=$insert_id");
    
    // Verify what was inserted
    $verify_result = $conn->query("SELECT image_path FROM offers WHERE id = $insert_id");
    if ($verify_row = $verify_result->fetch_assoc()) {
        error_log("ADD_OFFER: Verification - Database stored image_path = '" . $verify_row['image_path'] . "'");
    }
    
    echo json_encode(['status' => 'ok', 'offer_id' => $insert_id, 'image_path' => $image_path]);
    exit;
}

/* =========================
   GET OFFERS (BUYER)
========================= */
if ($action === 'get_offers') {
    $id = (int) $_GET['request_id'];
    $res = $conn->query("SELECT * FROM offers WHERE request_id = $id ORDER BY created_at DESC");
    $offers = $res->fetch_all(MYSQLI_ASSOC);
    
    // Debug logging
    error_log("GET_OFFERS: request_id=$id, offers_count=" . count($offers));
    foreach ($offers as $offer) {
        error_log("  Offer: seller=" . $offer['seller_name'] . ", image_path=" . ($offer['image_path'] ?? 'NULL'));
    }
    
    echo json_encode($offers);
    exit;
}


/* =========================
   GET HABITS (SELLER)
========================= */
if ($action === 'get_habits') {

    $res = $conn->query("
        SELECT avg_price, last_food, cheapest_count, total_orders
        FROM user_habits
        LIMIT 1
    ");

    if ($row = $res->fetch_assoc()) {
        echo json_encode($row);
    } else {
        echo json_encode(null);
    }
    exit;
}


/* =========================
   SAVE HABIT
========================= */
if ($action === 'save_habit') {

    $food  = $_POST['food_name'] ?? '';
    $price = isset($_POST['price']) ? (int)$_POST['price'] : 0;

    if (!$food || !$price) {
        echo json_encode(["error" => "Missing data"]);
        exit;
    }

    $res = $conn->query("SELECT * FROM user_habits LIMIT 1");

    if ($row = $res->fetch_assoc()) {
        $avg = $row['avg_price']
            ? round(($row['avg_price'] * 2 + $price) / 3)
            : $price;

        $stmt = $conn->prepare(
            "UPDATE user_habits SET avg_price=?, last_food=?"
        );
        $stmt->bind_param("is", $avg, $food);
        $stmt->execute();
    } else {
        $stmt = $conn->prepare(
            "INSERT INTO user_habits (avg_price, last_food)
             VALUES (?, ?)"
        );
        $stmt->bind_param("is", $price, $food);
        $stmt->execute();
    }

    echo json_encode(["success" => true]);
    exit;
}

/* =========================
   GET HABITS
========================= */
if ($action === 'save_habit') {

    $price = (int) ($_POST['price'] ?? 0);
    $food  = $_POST['food_name'] ?? '';
    $is_cheapest = (int) ($_POST['is_cheapest'] ?? 0);

    $res = $conn->query("SELECT * FROM user_habits LIMIT 1");

    if ($row = $res->fetch_assoc()) {

        $newAvg = round(($row['avg_price'] * $row['total_orders'] + $price)
                        / ($row['total_orders'] + 1));

        $stmt = $conn->prepare("
            UPDATE user_habits
            SET avg_price=?,
                last_food=?,
                cheapest_count = cheapest_count + ?,
                total_orders = total_orders + 1
        ");
        $stmt->bind_param("isii", $newAvg, $food, $is_cheapest);
        $stmt->execute();

    } else {
        $stmt = $conn->prepare("
            INSERT INTO user_habits
            (avg_price, last_food, cheapest_count, total_orders)
            VALUES (?, ?, ?, 1)
        ");
        $stmt->bind_param("isi", $price, $food, $is_cheapest);
        $stmt->execute();
    }

    echo json_encode(["success" => true]);
    exit;
}
