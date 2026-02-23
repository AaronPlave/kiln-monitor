import { useNotifications } from '../hooks/useNotifications';

export function Settings() {
  const { permission, enabled, setEnabled, requestPermission } = useNotifications();

  const handleToggleNotifications = async () => {
    if (permission === 'default') {
      await requestPermission();
    } else if (permission === 'granted') {
      setEnabled(!enabled);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-gray-900">Settings</h2>

      {/* Notifications */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Notifications</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-900 font-medium">Browser Notifications</p>
              <p className="text-sm text-gray-500">
                Get notified when firings complete or if errors occur
              </p>
            </div>
            {permission === 'denied' ? (
              <span className="text-sm text-red-600">Blocked in browser</span>
            ) : (
              <button
                onClick={handleToggleNotifications}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  enabled && permission === 'granted'
                    ? 'bg-kiln-600'
                    : 'bg-gray-200'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    enabled && permission === 'granted'
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            )}
          </div>
          {permission === 'default' && (
            <p className="text-xs text-amber-600">
              Click the toggle to enable notifications - your browser will ask for permission
            </p>
          )}
          {permission === 'denied' && (
            <p className="text-xs text-red-600">
              Notifications are blocked. Enable them in your browser settings for this site.
            </p>
          )}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">About</h3>
        <dl className="space-y-2">
          <div className="flex justify-between">
            <dt className="text-gray-500">Version</dt>
            <dd className="text-gray-900">0.1.0</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-500">Polling Interval</dt>
            <dd className="text-gray-900">1 minute</dd>
          </div>
        </dl>
      </div>

      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Configuration</h3>
        <p className="text-sm text-gray-500">
          Settings are managed through Cloudflare Worker environment variables.
          See the deployment documentation for details.
        </p>
      </div>

      <div className="bg-blue-50 rounded-lg p-4">
        <h3 className="text-sm font-medium text-blue-800">Tip</h3>
        <p className="text-sm text-blue-700 mt-1">
          This app automatically logs kiln data every minute during firings.
          All data is stored persistently and can be viewed in the Firings tab.
        </p>
      </div>
    </div>
  );
}
