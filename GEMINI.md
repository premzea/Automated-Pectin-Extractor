# WSL Terminal Enforcement Rule

The user operates this codebase using WSL (Windows Subsystem for Linux) Ubuntu, while the default terminal shell for the agent is Windows PowerShell.

**CRITICAL DIRECTIVE**: Whenever you need to execute bash commands, run Python scripts, or install pip dependencies for this project, you MUST route them through WSL. 

Do this by:
1. Using `wsl` or `wsl -e bash -c "..."` when running commands via the `run_command` tool.
2. Example for python: `wsl python3 main.py` or `wsl bash -c "source src/backend/.venv/bin/activate && python main.py"`
3. Example for npm: `wsl npm run dev`
4. NEVER attempt to run Unix-specific commands (like `ls`, `grep`, `cat`) directly in PowerShell unless wrapped in `wsl`.
