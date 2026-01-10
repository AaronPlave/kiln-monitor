-- Add actual start time and starting temperatures from Bartlett API
-- These come from the /kilns/view endpoint's latest_firing data

ALTER TABLE firing_sessions ADD COLUMN actual_start_time TEXT;
ALTER TABLE firing_sessions ADD COLUMN starting_temp_z1 REAL;
ALTER TABLE firing_sessions ADD COLUMN starting_temp_z2 REAL;
ALTER TABLE firing_sessions ADD COLUMN starting_temp_z3 REAL;
