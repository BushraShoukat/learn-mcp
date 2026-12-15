CREATE TABLE customers (
 org_id text NOT NULL, customer_id int NOT NULL, name text NOT NULL CHECK(trim(name)<>''),
 email text NOT NULL, city text NOT NULL CHECK(trim(city)<>''),
 PRIMARY KEY(org_id,customer_id), UNIQUE(org_id,email)
);
CREATE TABLE categories (
 org_id text NOT NULL, category_id int NOT NULL, name text NOT NULL CHECK(trim(name)<>''),
 PRIMARY KEY(org_id,category_id), UNIQUE(org_id,name)
);
CREATE TABLE products (
 org_id text NOT NULL, product_id int NOT NULL, name text NOT NULL CHECK(trim(name)<>''),
 category_id int NOT NULL, price numeric(12,2) NOT NULL CHECK(price>0),
 PRIMARY KEY(org_id,product_id), UNIQUE(org_id,name),
 FOREIGN KEY(org_id,category_id) REFERENCES categories(org_id,category_id)
);
CREATE TABLE orders (
 org_id text NOT NULL, order_id int NOT NULL, sold_on date NOT NULL, customer_id int NOT NULL,
 PRIMARY KEY(org_id,order_id), FOREIGN KEY(org_id,customer_id) REFERENCES customers(org_id,customer_id)
);
CREATE TABLE order_items (
 org_id text NOT NULL, order_id int NOT NULL, product_id int NOT NULL,
 quantity int NOT NULL CHECK(quantity>0), unit_price numeric(12,2) NOT NULL CHECK(unit_price>0),
 PRIMARY KEY(org_id,order_id,product_id),
 FOREIGN KEY(org_id,order_id) REFERENCES orders(org_id,order_id),
 FOREIGN KEY(org_id,product_id) REFERENCES products(org_id,product_id)
);
-- In this synthetic import the most recent customer record is authoritative.
INSERT INTO customers SELECT DISTINCT ON(org_id,customer_id)
 org_id,customer_id,customer_name,email,city FROM staging.order_headers
 ORDER BY org_id,customer_id,sold_on DESC,order_id DESC;
INSERT INTO categories SELECT DISTINCT org_id,category_id,category_name FROM staging.catalog;
INSERT INTO products SELECT org_id,product_id,product_name,category_id,price FROM staging.catalog;
INSERT INTO orders SELECT org_id,order_id,sold_on,customer_id FROM staging.order_headers;
INSERT INTO order_items SELECT org_id,order_id,product_id,quantity,unit_price FROM staging.lines;
