-- Migration: Add image_path column to offers table
-- Run this if you already have the offers table without the image_path column

ALTER TABLE offers ADD COLUMN image_path VARCHAR(500) AFTER contact;

-- Migration: Add location columns
ALTER TABLE offers ADD COLUMN seller_lat DECIMAL(10, 8) AFTER image_path;
ALTER TABLE offers ADD COLUMN seller_lng DECIMAL(11, 8) AFTER seller_lat;
ALTER TABLE offers ADD COLUMN seller_address VARCHAR(500) AFTER seller_lng;

-- Optional: Create index for faster queries
CREATE INDEX idx_image_path ON offers(image_path);
CREATE INDEX idx_seller_location ON offers(seller_lat, seller_lng);
