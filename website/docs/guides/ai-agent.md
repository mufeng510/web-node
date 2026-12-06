# AI Agent

The agent runs multi-step tasks against a library using the tools you allow.

## Create a task

From the AI page, give a goal, pick a library (and optionally a provider/model) and start the task. The agent plans steps and calls tools such as read, search, create, edit, delete and git operations.

## Permissions

Per-tool permissions are `allow`, `ask` or `deny`:

- `allow` executes immediately
- `ask` pauses the task until you approve
- `deny` blocks the tool

Set conservative defaults; the server enforces the permissions it is given (the UI defaults to `ask` for modifying tools).

## Watching a task

Tasks have a status (`pending`, `running`, `waiting`, `paused`, `completed`, `failed`, `cancelled`, `interrupted`), a current step and a total step count. You can inspect each step's tool call and result.

## Control

- **Approve / reject** a waiting step
- **Cancel** a running task
- **Rerun** a finished task

## Safety

- Lock files prevent two tasks from editing the same file.
- Run the agent on a library you can restore from git or trash.
- Review diffs before approving destructive tools.
