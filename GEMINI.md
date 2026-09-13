# WSL Drive Mapping and Execution Rules

The user operates this codebase using WSL (Windows Subsystem for Linux) Ubuntu, while the default terminal shell for the agent is Windows PowerShell. The WSL Linux filesystem is mapped to the Windows network drive `Z:\`.

### Path Mapping
- Windows `Z:\home\eduzea\...` corresponds to WSL Linux `/home/eduzea/...`.
- `Z:\` is a mapped network drive to the WSL container.

**CRITICAL DIRECTIVE**: Whenever you need to execute bash commands, run Python scripts, or install pip dependencies for this project, you MUST route them through WSL. 

Do this by:
1. **Never pass `Z:\...` as `Cwd` when running `wsl` in `run_command`**:
   - Running `wsl` from a `Z:\...` working directory causes WSL to attempt Windows drive translation, failing with: `wsl: Failed to translate 'Z:\...'`.
   - **Always** set `Cwd: "C:\\Users\\eduze"` (native Windows drive) and specify target path using `wsl --cd /home/eduzea/projects/pectin-extraction/bioreactor-studio ...` or `wsl bash -c "cd /home/eduzea/projects/pectin-extraction/bioreactor-studio && ..."`.
2. Example for python: `wsl --cd /home/eduzea/projects/pectin-extraction/bioreactor-studio bash -c "source src/backend/.venv/bin/activate && python src/backend/main.py"`
3. Example for tests: `wsl --cd /home/eduzea/projects/pectin-extraction/bioreactor-studio bash -c "src/backend/.venv/bin/python -m pytest src/backend/tests"`
4. Example for npm: run from Windows native node/npm or inside WSL without UNC paths.
5. NEVER attempt to run Unix-specific commands (like `ls`, `grep`, `cat`) directly in PowerShell unless wrapped in `wsl`.

# Workflow Rules
1. When planning using gstack skills (e.g. /plan-eng-review, /plan-ceo-review), the final output MUST be an \implementation_plan.md\ artifact outlining the proposed changes. Do not automatically mutate the source code during the review phase.
2. When executing code changes, ALWAYS create and checkout a new feature branch (e.g., \git checkout -b feature/xyz\). Never commit or push directly to \main\.
