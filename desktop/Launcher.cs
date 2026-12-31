using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

class PanggungJokesRecehDesktopApp
{
    static bool IsServerHealthy(string url, int timeoutMs = 1500)
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = timeoutMs;
            using (var resp = (HttpWebResponse)req.GetResponse())
            {
                return resp.StatusCode == HttpStatusCode.OK;
            }
        }
        catch
        {
            return false;
        }
    }

    static string FindBrowserExe()
    {
        string[] candidates = new string[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe")
        };
        foreach (var c in candidates)
        {
            if (File.Exists(c)) return c;
        }
        return null;
    }

    static string FindNodeExe()
    {
        string[] candidates = new string[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"nodejs\node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"nodejs\node.exe")
        };
        foreach (var c in candidates)
        {
            if (File.Exists(c)) return c;
        }
        return "node.exe";
    }

    [STAThread]
    static void Main(string[] args)
    {
        string appDir = AppDomain.CurrentDomain.BaseDirectory;
        string serverJs = Path.Combine(appDir, "server.js");
        if (!File.Exists(serverJs))
        {
            MessageBox.Show(
                "File server.js tidak ditemukan di folder aplikasi:\n" + appDir,
                "Panggung Jokes Receh 3D",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            return;
        }

        string cloudBaseUrl = "https://panggung-jokes-receh-3d.hostless.app";
        string cloudHealthUrl = cloudBaseUrl + "/api/health";
        string cloudStageUrl = cloudBaseUrl + "/?desktop=1";
        string healthUrl = "http://127.0.0.1:3001/api/health";
        string stageUrl = "http://localhost:3001/?desktop=1";
        bool forceLocal = false;
        if (args != null)
        {
            foreach (var a in args)
            {
                if (string.Equals(a, "--local", StringComparison.OrdinalIgnoreCase))
                {
                    forceLocal = true;
                }
            }
        }

        Process nodeProc = null;
        bool startedByUs = false;
        bool useCloud = false;

        try
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2
            if (!forceLocal && IsServerHealthy(cloudHealthUrl, 3500))
            {
                useCloud = true;
                stageUrl = cloudStageUrl;
            }

            if (!useCloud && !IsServerHealthy(healthUrl))
            {
                var nodePsi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "server.js",
                    WorkingDirectory = appDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                nodeProc = Process.Start(nodePsi);
                startedByUs = true;

                bool ready = false;
                for (int i = 0; i < 40; i++)
                {
                    Thread.Sleep(250);
                    if (IsServerHealthy(healthUrl))
                    {
                        ready = true;
                        break;
                    }
                    if (nodeProc != null && nodeProc.HasExited) break;
                }

                if (!ready)
                {
                    MessageBox.Show(
                        "Server lokal gagal menyala di port 3001.\nPastikan Node.js terpasang dan jalankan 'npm install' jika pertama kali.",
                        "Panggung Jokes Receh 3D",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                    return;
                }
            }

            string browser = FindBrowserExe();
            if (browser != null)
            {
                string profileDir = Path.Combine(appDir, ".desktop-profile-gpu");
                Directory.CreateDirectory(profileDir);

                var appPsi = new ProcessStartInfo
                {
                    FileName = browser,
                    Arguments = string.Format(
                        "--app=\"{0}\" --user-data-dir=\"{1}\" --window-size=1120,860 --force_high_performance_gpu --use-angle=d3d11 --autoplay-policy=no-user-gesture-required --ignore-gpu-blocklist --enable-gpu-rasterization --enable-webgl --enable-accelerated-2d-canvas --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows --no-first-run --no-default-browser-check",
                        stageUrl,
                        profileDir
                    ),
                    UseShellExecute = false
                };

                var winProc = Process.Start(appPsi);
                if (winProc != null && startedByUs)
                {
                    winProc.WaitForExit();
                }
            }
            else
            {
                Process.Start(new ProcessStartInfo { FileName = stageUrl, UseShellExecute = true });
                if (startedByUs)
                {
                    MessageBox.Show(
                        "Panggung Jokes Receh 3D sedang berjalan di browser.\nKlik OK untuk menghentikan server lokal saat selesai LIVE.",
                        "Panggung Jokes Receh 3D — Server Aktif",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                }
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show("Gagal menjalankan aplikasi: " + ex.Message, "Panggung Jokes Receh 3D", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            if (startedByUs && nodeProc != null && !nodeProc.HasExited)
            {
                try { nodeProc.Kill(); } catch { }
            }
        }
    }
}
