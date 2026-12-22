-- Proposed controlled vocabulary from prototype 2.1. Requires FAI-SSD approval before pilot.
insert into category (name, icon, color, sort_order) values
  ('Theft / Pilferage',                'fa-mask',            '#E11D48', 1),
  ('Traffic / Vehicular',              'fa-car-burst',       '#D97706', 2),
  ('Trespassing / Unauthorized Access','fa-person-walking-dashed-line-arrow-right', '#6366F1', 3),
  ('Safety Hazard / Fire',             'fa-fire',            '#EA580C', 4),
  ('Medical Emergency',                'fa-kit-medical',     '#0D9488', 5),
  ('Property Damage',                  'fa-hammer',          '#64748B', 6),
  ('Disturbance / Altercation',        'fa-users-slash',     '#9333EA', 7);

insert into subcategory (category_id, name)
select c.id, s.name from category c join (values
  ('Theft / Pilferage', 'Snatching / Pickpocketing'),
  ('Theft / Pilferage', 'Shoplifting'),
  ('Theft / Pilferage', 'Theft from vehicle'),
  ('Traffic / Vehicular', 'Collision'),
  ('Traffic / Vehicular', 'Illegal parking / Obstruction'),
  ('Traffic / Vehicular', 'Pedestrian involved'),
  ('Trespassing / Unauthorized Access', 'Perimeter breach'),
  ('Trespassing / Unauthorized Access', 'Restricted area entry'),
  ('Safety Hazard / Fire', 'Fire / Smoke'),
  ('Safety Hazard / Fire', 'Electrical hazard'),
  ('Safety Hazard / Fire', 'Flooding'),
  ('Medical Emergency', 'Illness'),
  ('Medical Emergency', 'Injury'),
  ('Property Damage', 'Estate infrastructure'),
  ('Property Damage', 'Vandalism'),
  ('Disturbance / Altercation', 'Verbal altercation'),
  ('Disturbance / Altercation', 'Physical altercation')
) as s (category, name) on s.category = c.name;

-- Map centres are working approximations; names must match tools/basemap/build_basemap.py.
insert into zone (name, latitude, longitude, sort_order) values
  ('Northgate Cyberzone',     14.4248, 121.0390, 1),
  ('Civic Drive / Westgate',  14.4222, 121.0350, 2),
  ('Spectrum Midway',         14.4176, 121.0367, 3),
  ('Palm Promenade',          14.4162, 121.0331, 4),
  ('Corporate Woods',         14.4108, 121.0385, 5),
  ('Festival Mall Perimeter', 14.4170, 121.0407, 6),
  ('South Station Terminal',  14.4212, 121.0434, 7);

-- Role mailboxes, never individuals. Replace the placeholder addresses before enabling mail.
insert into notification_group (code, name, emails, sort_order) values
  ('SUPERVISOR', 'Supervisor',           'ssd.supervisor@example.invalid', 1),
  ('MANAGER',    'Manager',              'ssd.manager@example.invalid',    2),
  ('DEPT_HEAD',  'Department Head',      'ssd.head@example.invalid',       3),
  ('FC_GM',      'Filinvest City GM',    'fc.gm@example.invalid',          4),
  ('DSU',        'DSU',                  'dsu@example.invalid',            5);

insert into escalation_rule (severity, group_code) values
  ('LOW', 'SUPERVISOR'),
  ('MEDIUM', 'SUPERVISOR'), ('MEDIUM', 'MANAGER'),
  ('HIGH', 'SUPERVISOR'), ('HIGH', 'MANAGER'), ('HIGH', 'DEPT_HEAD'), ('HIGH', 'FC_GM'),
  ('CRITICAL', 'SUPERVISOR'), ('CRITICAL', 'MANAGER'), ('CRITICAL', 'DEPT_HEAD'), ('CRITICAL', 'FC_GM'), ('CRITICAL', 'DSU');
