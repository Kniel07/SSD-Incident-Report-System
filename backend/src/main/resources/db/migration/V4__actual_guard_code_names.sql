-- Code names supplied by FAI-SSD, in place of the placeholders of V3. Reports keep the name they were filed with.
update guard_code set name = 'OIC' where name = 'Rover 1';
update guard_code set name = 'Alpha' where name = 'Rover 2';
update guard_code set name = 'Bravo' where name = 'Rover 3';
update guard_code set name = 'Charlie' where name = 'Rover 4';
update guard_code set name = 'Delta' where name = 'Rover 5';
update guard_code set name = 'Echo' where name = 'Rover 6';
update guard_code set name = 'Foxtrot' where name = 'Rover 7';
update guard_code set name = 'Golf' where name = 'Rover 8';
insert into guard_code (name, sort_order) values
  ('Hawk', 9),
  ('Lima', 10),
  ('Juliet', 11),
  ('Kilo', 12),
  ('Central 1', 13),
  ('Central 2', 14),
  ('Whisky', 15),
  ('Battle Truck', 16);
