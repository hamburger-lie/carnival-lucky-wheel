CREATE TABLE users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, phone VARCHAR(20) NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL, role TEXT NOT NULL DEFAULT 'buyer',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE booths (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(150) NOT NULL, area DECIMAL(8,2) NOT NULL,
 quota INT NOT NULL, owner_id BIGINT NOT NULL, FOREIGN KEY (owner_id) REFERENCES users(id)
);
CREATE TABLE applications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id BIGINT NOT NULL UNIQUE, sector VARCHAR(100) NOT NULL,
 credential_number VARCHAR(100) NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 review_note TEXT, submissions INT NOT NULL DEFAULT 1, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE application_files (
 id INTEGER PRIMARY KEY AUTOINCREMENT, application_id BIGINT NOT NULL, file_path VARCHAR(500) NOT NULL,
 FOREIGN KEY (application_id) REFERENCES applications(id)
);
CREATE TABLE invitations (
 id INTEGER PRIMARY KEY AUTOINCREMENT, inviter_id BIGINT NOT NULL, invitee_id BIGINT NOT NULL UNIQUE,
 rewarded_at DATETIME, FOREIGN KEY (inviter_id) REFERENCES users(id), FOREIGN KEY (invitee_id) REFERENCES users(id)
);
CREATE TABLE checkins (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id BIGINT NOT NULL, checkin_date DATE NOT NULL,
 operator_id BIGINT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE (user_id,checkin_date), FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE transactions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, booth_id BIGINT NOT NULL, buyer_id BIGINT NOT NULL,
 amount DECIMAL(12,2) NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, confirmed_at DATETIME,
 UNIQUE (booth_id,buyer_id), FOREIGN KEY (booth_id) REFERENCES booths(id), FOREIGN KEY (buyer_id) REFERENCES users(id)
);
CREATE TABLE coupons (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id BIGINT NOT NULL, type TEXT NOT NULL,
 source_type VARCHAR(40) NOT NULL, source_id BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'available',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (source_type,source_id,user_id),
 FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE prizes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, pool TEXT NOT NULL,
 name VARCHAR(150) NOT NULL, total INT NOT NULL, remaining INT NOT NULL,
 prize_date DATE, weight INT NOT NULL DEFAULT 0
);
CREATE TABLE prize_rates (
 prize_id INTEGER PRIMARY KEY, basis_points INTEGER NOT NULL
);
CREATE TABLE draws (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_key VARCHAR(100) NOT NULL UNIQUE, coupon_id BIGINT NOT NULL UNIQUE,
 user_id BIGINT NOT NULL, prize_id BIGINT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (coupon_id) REFERENCES coupons(id), FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (prize_id) REFERENCES prizes(id)
);
CREATE TABLE redemptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, draw_id BIGINT NOT NULL UNIQUE, operator_id BIGINT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (draw_id) REFERENCES draws(id)
);
CREATE TABLE audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id BIGINT NOT NULL, action VARCHAR(100) NOT NULL,
 entity_type VARCHAR(60) NOT NULL, entity_id BIGINT NOT NULL, detail JSON,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO users(id,phone,name,role) VALUES (1,'13800000001','工作人员','admin'),(2,'13800000003','展商','merchant'),(3,'13800000002','林女士','buyer');
INSERT INTO applications(user_id,sector,credential_number,status) VALUES(3,'专业美容院线','LOCAL-001','approved');
INSERT INTO booths(name,area,quota,owner_id) VALUES('花漾美业 · A08',18,8,2);
INSERT INTO prizes(id,pool,name,total,remaining) VALUES
 (1,'qualification','一等奖 · iPhone 18',30,30),
 (2,'transaction','一等奖 · iPhone 18',1,1),
 (3,'qualification','二等奖 · 华为平板',50,50),
 (4,'qualification','三等奖 · AirPods',100,100),
 (5,'transaction','二等奖 · 华为平板',1,1),
 (6,'transaction','三等奖 · Pocket 4 全能套装',1,1);
INSERT INTO prize_rates(prize_id,basis_points) VALUES (1,1500),(3,2500),(4,5000);
