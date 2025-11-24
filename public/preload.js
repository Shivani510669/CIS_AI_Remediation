const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  // OS Detection
  detectOS: () => ipcRenderer.invoke('detect-os'),
  
  // System Information
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
  
  // Compliance Checking
  runComplianceCheck: (osType) => ipcRenderer.invoke('run-compliance-check', osType),
  
  // AI Remediation
  getAIRemediation: (check, systemInfo) => 
    ipcRenderer.invoke('get-ai-remediation', check, systemInfo),
  
  // Fix Application - REAL EXECUTION
  applyFix: (fixCommands, checkId) => 
    ipcRenderer.invoke('apply-fix', fixCommands, checkId),
  
  // Re-check single check after fix
  recheckSingle: (check, osType) =>
    ipcRenderer.invoke('recheck-single', check, osType),
  
  // Report Generation
  generateReport: (data) => ipcRenderer.invoke('generate-report', data),
  
  // Privilege Check
  checkPrivileges: () => ipcRenderer.invoke('check-privileges'),
  
  // Logging
  logMessage: (message) => ipcRenderer.send('log-message', message),
  
  // Platform info
  isElectron: true,
  platform: process.platform
});

// Log preload success
console.log('✅ Preload script loaded successfully');
console.log(`Platform: ${process.platform}`);
