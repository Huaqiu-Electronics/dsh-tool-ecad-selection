# Failure ownership and recovery

When adding an operation, identify which component can observe its outcome and which component can recover. Keep diagnostic context when translating errors across the host or renderer boundary.

## Selection behavior under design

If a selection change can fail, distinguish a rejected change, an applied change, and an outcome the source view cannot confirm. A receiving preview may fail to display a committed result. Report that display failure through the receiving view without treating it as a clear operation.

If a future transport can lose a reply, check the current authoritative selection before deciding whether to retry. Cancel unfinished gestures and dispose of subscriptions when their owning preview closes. Define the exact recovery behavior with the selection contract.

Use [testing](testing.md) to verify the affected source and receiving paths. Exercise cancellation or recovery when the changed code owns it.
