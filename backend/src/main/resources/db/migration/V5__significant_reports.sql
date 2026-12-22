-- ComCen's answer to "Is the report significant?". Null for reports approved before the question existed.
alter table incident add column significant boolean;
