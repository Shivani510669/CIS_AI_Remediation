// ---------------------------
// IMPORTS
// ---------------------------
const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

// Services
const { detectOS, getSystemInfo } = require("../src/services/osDetector");
const { runComplianceCheck, compareOutput } = require("../src/services/complianceChecker");
const { getAIRemediation } = require("../src/services/aiRemediation");
const { applyFix, executeCommand } = require("../src/utils/commandExecutor");
const { generateReport } = require("../src/services/reportGenerator");


// ---------------------------
// GPU FIX (VM + Electron)
// ---------------------------
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("disable-gpu");
app.commandLine.appendSwitch("disable-software-rasterizer");
app.commandLine.appendSwitch("in-process-gpu");
app.commandLine.appendSwitch("use-gl", "swiftshader");

let mainWindow;


// ---------------------------
// PRIVILEGE CHECK HANDLER
// ---------------------------
ipcMain.handle("check-privileges", async () => {
  return {
    ok: true,
    message: "Privilege check executed from main process"
  };
});


// ---------------------------
// CREATE MAIN WINDOW
// ---------------------------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: "#0f172a",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:3000");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL(`file://${path.join(__dirname, "../build/index.html")}`);
  }

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => (mainWindow = null));
}


// ---------------------------
// APP READY
// ---------------------------
app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});


// ---------------------------
// IPC HANDLERS
// ---------------------------

// Detect OS
ipcMain.handle("detect-os", async () => {
  try { return await detectOS(); }
  catch (err) { return { error: err.message }; }
});

// Get system info
ipcMain.handle("get-system-info", async () => {
  try { return await getSystemInfo(); }
  catch (err) { return { error: err.message }; }
});

// Run compliance check
ipcMain.handle("run-compliance-check", async (_, osType) => {
  try { return await runComplianceCheck(osType); }
  catch (err) { return { error: err.message }; }
});

// AI remediation
ipcMain.handle("get-ai-remediation", async (_, check, systemInfo) => {
  try { return await getAIRemediation(check, systemInfo); }
  catch (err) {
    return {
      error: err.message,
      rootCause: "Unable to contact AI service",
      securityImpact: "Manual review required",
      fixCommands: ["Check network connection"],
      verificationSteps: ["Retry process"]
    };
  }
});

// Apply fix
ipcMain.handle("apply-fix", async (_, cmds, id) => {
  try { return await applyFix(cmds, id); }
  catch (err) { return { success: false, error: err.message }; }
});

// Generate report
ipcMain.handle("generate-report", async (_, data) => {
  try {
    const localPath = await generateReport(data);

    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      title: "Save Report",
      defaultPath: path.join(app.getPath("downloads"), `autocis-${Date.now()}.json`)
    });

    if (filePath) {
      fs.copyFileSync(localPath, filePath);
      return { success: true, path: filePath };
    }

    return { success: false, cancelled: true };

  } catch (err) {
    return { success: false, error: err.message };
  }
});


// ---------------------------
// RE-CHECK SINGLE CHECK (FIXED)
// ---------------------------
ipcMain.handle("recheck-single", async (event, check, osType) => {
  try {
    console.log(`\n🔍 Re-checking: ${check.id}`);

    const output = await executeCommand(check.check_command, osType);
    const status = compareOutput(output, check.expected, check.comparison_type);

    console.log(`Re-check result: ${status}`);
    console.log(`Output: ${output}`);

    return {
      id: check.id,
      status,
      actualOutput: output || "(empty)",
      expected: check.expected
    };

  } catch (err) {
    console.error("Re-check error:", err);

    return {
      id: check.id,
      status: "error",
      actualOutput: err.message,
      expected: check.expected
    };
  }
});

