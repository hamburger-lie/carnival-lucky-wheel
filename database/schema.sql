CREATE TABLE users (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, phone VARCHAR(20) NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL, role ENUM('buyer','merchant','admin','reviewer','checkin','redeemer') NOT NULL DEFAULT 'buyer',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE booths (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(150) NOT NULL, area DECIMAL(8,2) NOT NULL,
 quota INT NOT NULL, owner_id BIGINT NOT NULL, FOREIGN KEY (owner_id) REFERENCES users(id)
);
CREATE TABLE applications (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL UNIQUE, sector VARCHAR(100) NOT NULL,
 credential_number VARCHAR(100) NOT NULL, status ENUM('pending','supplement','approved','rejected') NOT NULL DEFAULT 'pending',
 review_note TEXT, submissions INT NOT NULL DEFAULT 1, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id), INDEX (credential_number)
);
CREATE TABLE application_files (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, application_id BIGINT NOT NULL, file_path VARCHAR(500) NOT NULL,
 FOREIGN KEY (application_id) REFERENCES applications(id)
);
CREATE TABLE invitations (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, inviter_id BIGINT NOT NULL, invitee_id BIGINT NOT NULL UNIQUE,
 rewarded_at DATETIME, FOREIGN KEY (inviter_id) REFERENCES users(id), FOREIGN KEY (invitee_id) REFERENCES users(id)
);
CREATE TABLE checkins (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL, checkin_date DATE NOT NULL,
 operator_id BIGINT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY user_day (user_id,checkin_date), FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE transactions (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, booth_id BIGINT NOT NULL, buyer_id BIGINT NOT NULL,
 amount DECIMAL(12,2) NOT NULL, status ENUM('pending','confirmed','cancelled') NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, confirmed_at DATETIME,
 UNIQUE KEY booth_buyer (booth_id,buyer_id), FOREIGN KEY (booth_id) REFERENCES booths(id), FOREIGN KEY (buyer_id) REFERENCES users(id)
);
CREATE TABLE coupons (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL, type ENUM('qualification','transaction') NOT NULL,
 source_type VARCHAR(40) NOT NULL, source_id BIGINT NOT NULL, status ENUM('available','used','expired') NOT NULL DEFAULT 'available',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY source_coupon (source_type,source_id,user_id),
 FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE prizes (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, pool ENUM('qualification','transaction') NOT NULL,
 name VARCHAR(150) NOT NULL, total INT NOT NULL, remaining INT NOT NULL,
 prize_date DATE, weight INT NOT NULL DEFAULT 0
);
CREATE TABLE draws (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, request_key VARCHAR(100) NOT NULL UNIQUE, coupon_id BIGINT NOT NULL UNIQUE,
 user_id BIGINT NOT NULL, prize_id BIGINT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (coupon_id) REFERENCES coupons(id), FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (prize_id) REFERENCES prizes(id)
);
CREATE TABLE redemptions (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, draw_id BIGINT NOT NULL UNIQUE, operator_id BIGINT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (draw_id) REFERENCES draws(id)
);
CREATE TABLE audit_logs (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, actor_id BIGINT NOT NULL, action VARCHAR(100) NOT NULL,
 entity_type VARCHAR(60) NOT NULL, entity_id BIGINT NOT NULL, detail JSON,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS prize_rates (prize_id BIGINT PRIMARY KEY,basis_points INT NOT NULL);
CREATE TABLE IF NOT EXISTS daily_releases (day DATE PRIMARY KEY,release_minute INT NOT NULL,release_end INT NOT NULL DEFAULT 1020,prize_id BIGINT);
