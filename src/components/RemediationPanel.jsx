import React, { useState, useEffect } from 'react';
import { Zap, Loader, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';

const RemediationPanel = ({ selectedCheck, systemInfo, onCheckUpdate, onRequestRecheck }) => {
  const [loading, setLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState(null);
  const [applying, setApplying] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);
  const [executionLogs, setExecutionLogs] = useState([]);

  useEffect(() => {
    if (selectedCheck && !selectedCheck.aiSuggestion) {
      fetchAIRemediation();
    } else if (selectedCheck?.aiSuggestion) {
      setAiResponse(selectedCheck.aiSuggestion);
      setApplySuccess(selectedCheck.remediated);
    }
  }, [selectedCheck]);

  const fetchAIRemediation = async () => {
    setLoading(true);
    setAiResponse(null);
    setApplySuccess(false);
    setExecutionLogs([]);

    try {
      console.log('🤖 Fetching AI remediation from Claude...');
      
      if (window.electronAPI) {
        const response = await window.electronAPI.getAIRemediation(selectedCheck, systemInfo);
        console.log('✅ AI remediation received:', response);
        setAiResponse(response);
      } else {
        throw new Error('Electron API not available');
      }
    } catch (error) {
      console.error('❌ AI fetch error:', error);
      setAiResponse({
        rootCause: 'Unable to analyze - ' + error.message,
        securityImpact: 'Manual review required',
        fixCommands: ['AI service temporarily unavailable'],
        verificationSteps: ['Retry after resolving the issue']
      });
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFix = async () => {
    if (!aiResponse?.fixCommands || aiResponse.fixCommands.length === 0) {
      alert('❌ No fix commands available to execute');
      return;
    }

    // Filter out comment lines
    const executableCommands = aiResponse.fixCommands.filter(cmd => 
      cmd && cmd.trim() && !cmd.trim().startsWith('#')
    );

    if (executableCommands.length === 0) {
      alert('❌ No executable commands found (only comments)');
      return;
    }

    const commandList = executableCommands.map((cmd, i) => `${i + 1}. ${cmd}`).join('\n');
    const confirmed = window.confirm(
      `⚠️ IMPORTANT: This will execute the following commands on your system:\n\n${commandList}\n\n` +
      `Platform: ${systemInfo.platform}\n\n` +
      `Do you want to proceed?\n\n` +
      `Note: A backup will be created before execution.`
    );

    if (!confirmed) {
      console.log('User cancelled fix application');
      return;
    }

    setApplying(true);
    setApplySuccess(false);
    setExecutionLogs([]);

    try {
      console.log('🔧 Starting fix application...');
      console.log(`Commands to execute: ${executableCommands.length}`);

      addLog('🔄 Initiating remediation process...', 'info');
      addLog(`📝 Commands to execute: ${executableCommands.length}`, 'info');

      if (window.electronAPI) {
        // Execute the fix commands
        addLog('⚙️ Executing fix commands...', 'info');
        const result = await window.electronAPI.applyFix(executableCommands, selectedCheck.id);
        
        console.log('Fix result:', result);

        if (result.success) {
          addLog('✅ All commands executed successfully!', 'success');
          
          // Log each executed command
          if (result.results && result.results.length > 0) {
            result.results.forEach((r, i) => {
              addLog(`✓ Command ${i + 1}: ${r.command}`, 'success');
              if (r.output) {
                addLog(`  Output: ${r.output.substring(0, 100)}`, 'info');
              }
            });
          }

          // Wait a moment for system to apply changes
          addLog('⏳ Waiting for system to apply changes...', 'info');
          await new Promise(resolve => setTimeout(resolve, 2000));

          // Re-check the specific check to verify fix
          addLog('🔍 Re-checking compliance status...', 'info');
          const recheckResult = await window.electronAPI.recheckSingle(selectedCheck, systemInfo.os);
          
          console.log('Recheck result:', recheckResult);

          if (recheckResult.status === 'pass') {
            addLog('✅ VERIFICATION PASSED! Check is now compliant!', 'success');
            setApplySuccess(true);

            // Update the check in parent component
            onCheckUpdate({ 
              ...selectedCheck, 
              remediated: true, 
              status: 'pass',
              actualOutput: recheckResult.actualOutput,
              aiSuggestion: aiResponse,
              remediationTimestamp: new Date().toISOString()
            });

            alert('✅ SUCCESS!\n\nRemediation applied successfully!\nThe check is now PASSING.\n\nThe dashboard will update automatically.');

            // Request full recheck to update all stats
            if (onRequestRecheck) {
              setTimeout(() => {
                onRequestRecheck();
              }, 1000);
            }

          } else if (recheckResult.status === 'fail') {
            addLog('⚠️ VERIFICATION FAILED: Check is still failing', 'warning');
            addLog(`Expected: ${recheckResult.expected}`, 'info');
            addLog(`Actual: ${recheckResult.actualOutput}`, 'info');
            
            alert('⚠️ PARTIAL SUCCESS\n\nCommands executed, but check still failing.\n\nPossible reasons:\n- Commands need time to take effect\n- System restart required\n- Additional steps needed\n\nCheck the logs for details.');

            // Still mark as remediated but keep as failed
            onCheckUpdate({ 
              ...selectedCheck, 
              remediated: true, 
              status: 'fail',
              actualOutput: recheckResult.actualOutput,
              aiSuggestion: aiResponse,
              remediationTimestamp: new Date().toISOString()
            });
          }

        } else {
          // Commands failed
          addLog('❌ Command execution failed!', 'error');
          
          if (result.errors && result.errors.length > 0) {
            result.errors.forEach((err, i) => {
              addLog(`✗ Error ${i + 1}: ${err.command}`, 'error');
              addLog(`  ${err.error}`, 'error');
            });
          }

          alert(`❌ EXECUTION FAILED\n\n${result.message}\n\nCheck the logs for details.`);
        }

      } else {
        throw new Error('Electron API not available');
      }

    } catch (error) {
      console.error('❌ Fix application error:', error);
      addLog(`❌ Critical error: ${error.message}`, 'error');
      alert(`❌ CRITICAL ERROR\n\n${error.message}\n\nFix could not be applied.`);
    } finally {
      setApplying(false);
    }
  };

  const addLog = (message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setExecutionLogs(prev => [...prev, { message, type, timestamp }]);
    console.log(`[${type.toUpperCase()}] ${message}`);
  };

  if (!selectedCheck) {
    return (
      <div className="bg-slate-800/50 rounded-lg p-12 border border-slate-700 text-center">
        <AlertCircle className="w-16 h-16 text-slate-600 mx-auto mb-4" />
        <p className="text-slate-400 text-lg mb-2">No check selected</p>
        <p className="text-slate-500 text-sm">Go to Results tab and click "AI Fix" on any failed check</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">AI-Powered Remediation</h2>
        {selectedCheck.remediated && (
          <span className="px-3 py-1 bg-green-500/20 text-green-400 rounded-lg text-sm font-medium">
            ✓ Remediated
          </span>
        )}
      </div>

      <div className="bg-slate-800/50 rounded-lg p-6 border border-slate-700">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <h3 className="text-lg font-semibold">{selectedCheck.title}</h3>
            <p className="text-sm text-slate-400 mt-1">CIS ID: {selectedCheck.id}</p>
          </div>
          <span className={`px-3 py-1 rounded text-sm font-medium flex-shrink-0 ${
            selectedCheck.severity === 'high' ? 'bg-red-500/20 text-red-400' :
            selectedCheck.severity === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
            'bg-blue-500/20 text-blue-400'
          }`}>
            {selectedCheck.severity} severity
          </span>
        </div>

        {/* Check Details */}
        <div className="bg-slate-900/50 rounded-lg p-4 mb-4">
          <div className="space-y-2 text-sm">
            <div>
              <span className="text-slate-400">Current Status:</span>
              <span className={`ml-2 font-medium ${
                selectedCheck.status === 'pass' ? 'text-green-400' :
                selectedCheck.status === 'fail' ? 'text-red-400' : 'text-yellow-400'
              }`}>
                {selectedCheck.status.toUpperCase()}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Expected:</span>
              <span className="ml-2 text-slate-300 font-mono text-xs">{selectedCheck.expected}</span>
            </div>
            <div>
              <span className="text-slate-400">Actual:</span>
              <span className="ml-2 text-slate-300 font-mono text-xs">{selectedCheck.actualOutput}</span>
            </div>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader className="w-8 h-8 animate-spin text-cyan-400" />
            <span className="ml-3 text-slate-400">Analyzing with Claude AI...</span>
          </div>
        )}

        {/* AI Response */}
        {!loading && aiResponse && (
          <div className="space-y-4">
            {/* Root Cause */}
            <div className="bg-slate-900/50 rounded-lg p-4">
              <h4 className="font-semibold text-red-400 mb-2 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Root Cause Analysis
              </h4>
              <p className="text-slate-300 text-sm leading-relaxed">{aiResponse.rootCause}</p>
            </div>

            {/* Security Impact */}
            <div className="bg-slate-900/50 rounded-lg p-4">
              <h4 className="font-semibold text-yellow-400 mb-2 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Security Impact
              </h4>
              <p className="text-slate-300 text-sm leading-relaxed">{aiResponse.securityImpact}</p>
            </div>

            {/* Fix Commands */}
            <div className="bg-slate-900/50 rounded-lg p-4">
              <h4 className="font-semibold text-green-400 mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4" />
                Remediation Commands (Will be executed)
              </h4>
              <div className="space-y-2">
                {aiResponse.fixCommands && aiResponse.fixCommands.map((cmd, idx) => (
                  <div key={idx} className="bg-slate-950 rounded p-3">
                    <div className="flex items-start gap-2">
                      <span className="text-cyan-400 font-mono text-xs mt-1">{idx + 1}.</span>
                      <code className="text-cyan-300 text-sm flex-1 break-all">{cmd}</code>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Verification Steps */}
            <div className="bg-slate-900/50 rounded-lg p-4">
              <h4 className="font-semibold text-blue-400 mb-3 flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                Verification Steps
              </h4>
              <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300">
                {aiResponse.verificationSteps && aiResponse.verificationSteps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">{step}</li>
                ))}
              </ol>
            </div>

            {/* Execution Logs */}
            {executionLogs.length > 0 && (
              <div className="bg-slate-900/50 rounded-lg p-4">
                <h4 className="font-semibold text-purple-400 mb-3 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4" />
                  Execution Logs
                </h4>
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {executionLogs.map((log, idx) => (
                    <div key={idx} className={`text-xs font-mono p-2 rounded ${
                      log.type === 'success' ? 'text-green-400 bg-green-500/10' :
                      log.type === 'error' ? 'text-red-400 bg-red-500/10' :
                      log.type === 'warning' ? 'text-yellow-400 bg-yellow-500/10' :
                      'text-slate-400 bg-slate-800/50'
                    }`}>
                      <span className="text-slate-500">[{log.timestamp}]</span> {log.message}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Apply Button */}
            {!selectedCheck.remediated && (
              <button
                onClick={handleApplyFix}
                disabled={applying || applySuccess}
                className="w-full flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 disabled:bg-slate-700 disabled:cursor-not-allowed px-6 py-3 rounded-lg font-medium transition-colors"
              >
                {applying ? (
                  <>
                    <Loader className="w-5 h-5 animate-spin" />
                    Executing Commands on System...
                  </>
                ) : applySuccess ? (
                  <>
                    <CheckCircle className="w-5 h-5" />
                    Fix Applied & Verified Successfully
                  </>
                ) : (
                  <>
                    <Zap className="w-5 h-5" />
                    Execute Remediation Commands
                  </>
                )}
              </button>
            )}

            {selectedCheck.remediated && (
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4 flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-green-400 font-medium">✅ Remediation Applied Successfully</p>
                  <p className="text-slate-400 text-sm mt-1">
                    This check has been remediated and verified
                    {selectedCheck.remediationTimestamp && (
                      <span className="ml-1">
                        at {new Date(selectedCheck.remediationTimestamp).toLocaleString()}
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default RemediationPanel;
