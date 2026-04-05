import * as vscode from 'vscode';
import { CalendarViewProvider } from './calendarView';
import { clearAuth } from './googleAuth';

export function activate(context: vscode.ExtensionContext) {
  const provider = new CalendarViewProvider(context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      CalendarViewProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Auto-refresh timer
  const config = vscode.workspace.getConfiguration('todayCalendar');
  const intervalMins = config.get<number>('refreshIntervalMinutes', 10);
  const timer = setInterval(() => provider.refresh(), intervalMins * 60 * 1000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });

  // Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('todayCalendar.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('todayCalendar.signOut', async () => {
      await clearAuth(context);
      vscode.window.showInformationMessage(
        'Today Calendar: Signed out. The panel will prompt for re-authorization on next refresh.'
      );
    })
  );
}

export function deactivate() {}
