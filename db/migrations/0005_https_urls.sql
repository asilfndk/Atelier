-- Links are checked and stored over https only; rows tracked with an http link are upgraded
-- so that the panel still recognizes them.
UPDATE tracked_products SET url = 'https://' || substr(url, 8) WHERE url LIKE 'http://%';
