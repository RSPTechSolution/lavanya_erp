-- CreateIndex
CREATE INDEX "Punch_timestamp_idx" ON "Punch"("timestamp");

-- CreateIndex
CREATE INDEX "AttendanceDay_date_idx" ON "AttendanceDay"("date");

-- CreateIndex
CREATE INDEX "AttendanceDay_status_idx" ON "AttendanceDay"("status");

-- CreateIndex
CREATE INDEX "HrPunch_timestamp_idx" ON "HrPunch"("timestamp");

-- CreateIndex
CREATE INDEX "HrAttendanceDay_date_idx" ON "HrAttendanceDay"("date");

-- CreateIndex
CREATE INDEX "HrAttendanceDay_status_idx" ON "HrAttendanceDay"("status");
