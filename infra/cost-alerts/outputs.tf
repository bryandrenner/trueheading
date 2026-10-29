output "teardown_reminder_state_machine_arn" {
  description = "The state machine that checks whether the environment is still up, and emails a reminder if it is. Start it by hand to test the reminder."
  value       = aws_sfn_state_machine.teardown_reminder.arn
}
