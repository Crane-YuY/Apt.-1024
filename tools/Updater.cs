// Windows .NET Framework 4.x, C# 5. Run a copy outside the directory it replaces.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class Updater
{
    const string Exe = "AI公寓.exe";
    const string Digest = @"\A[0-9a-f]{64}\z";
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);

    [DataContract]
    sealed class Entry
    {
        [DataMember(IsRequired = true)] public string path;
        [DataMember(IsRequired = true)] public string sha256;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct FileInfoNative
    {
        public uint attributes, createdLow, createdHigh, accessedLow, accessedHigh,
            writtenLow, writtenHigh, volume, sizeHigh, sizeLow, links, indexHigh, indexLow;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInfoNative info);

    static void Require(bool ok)
    {
        if (!ok) throw new InvalidDataException();
    }

    static void Plain(string path, bool directory)
    {
        FileAttributes flags = File.GetAttributes(path);
        Require((flags & FileAttributes.ReparsePoint) == 0 &&
            ((flags & FileAttributes.Directory) != 0) == directory);
    }

    // File.Exists returns false for some inaccessible or dangling links.
    static void RequireAbsent(string path)
    {
        try { File.GetAttributes(path); }
        catch (FileNotFoundException) { return; }
        throw new InvalidDataException();
    }

    static FileStream OpenFile(string path)
    {
        Plain(path, false);
        FileStream file = File.OpenRead(path);
        try
        {
            FileInfoNative info;
            Require(GetFileInformationByHandle(file.SafeFileHandle, out info) && info.links == 1);
            return file;
        }
        catch { file.Dispose(); throw; }
    }

    static string Hash(Stream stream)
    {
        using (SHA256 sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    static Dictionary<string, string> ReadIndex(string index, string digest)
    {
        using (FileStream file = OpenFile(index))
        {
            Require(file.Length <= 8 * 1024 * 1024 && Hash(file) == digest);
            file.Position = 0;
            var serializer = new DataContractJsonSerializer(typeof(Entry[]));
            var entries = (Entry[])serializer.ReadObject(file);
            Require(entries.Length > 0 && entries.Length <= 4096);
            var expected = new Dictionary<string, string>(StringComparer.Ordinal);
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (Entry e in entries)
            {
                Require(names.Add(e.path) && Regex.IsMatch(e.sha256, Digest));
                expected.Add(e.path, e.sha256);
            }
            Require(expected.ContainsKey(Exe));
            return expected;
        }
    }

    // Only names enumerated on disk are opened. Index strings are comparison keys,
    // never arguments to Path.Combine or file operations, even for a malformed index.
    static int CheckTree(string root, string prefix, Dictionary<string, string> expected,
                         List<FileStream> held)
    {
        Plain(root, true);
        int count = 0;
        foreach (FileSystemInfo item in new DirectoryInfo(root).GetFileSystemInfos())
        {
            Require((item.Attributes & FileAttributes.ReparsePoint) == 0);
            string name = prefix + item.Name;
            if ((item.Attributes & FileAttributes.Directory) != 0)
            {
                int children = CheckTree(item.FullName, name + "/", expected, held);
                Require(expected == null || children > 0);
                count += children;
            }
            else if (expected != null)
            {
                string digest;
                Require(expected.TryGetValue(name, out digest));
                FileStream file = OpenFile(item.FullName);
                if (held != null) held.Add(file);
                try { Require(Hash(file) == digest); }
                finally { if (held == null) file.Dispose(); }
                count++;
            }
        }
        return count;
    }

    static void Move(string source, string destination)
    {
        // Chromium subprocesses and scanners can briefly hold handles after exit.
        Stopwatch elapsed = Stopwatch.StartNew();
        for (;;)
        {
            Plain(source, true);
            RequireAbsent(destination);
            try { Directory.Move(source, destination); return; }
            catch (IOException) { if (elapsed.ElapsedMilliseconds >= 5000) throw; }
            catch (UnauthorizedAccessException) { if (elapsed.ElapsedMilliseconds >= 5000) throw; }
            Thread.Sleep(150);
        }
    }

    static Process Launch(string app, string args)
    {
        Plain(app, true);
        string program = Path.Combine(app, Exe);
        Plain(program, false);
        return Process.Start(new ProcessStartInfo(program, args) {
            WorkingDirectory = app, UseShellExecute = false, CreateNoWindow = true
        });
    }

    static bool Ready(string path, string token)
    {
        try
        {
            using (FileStream file = OpenFile(path))
            using (var reader = new StreamReader(file, Utf8, false))
                return file.Length == token.Length && reader.ReadToEnd() == token;
        }
        catch (IOException) { return false; } // May not exist yet, or still being written.
    }

    static void WaitForParent(int pid)
    {
        Process parent;
        try { parent = Process.GetProcessById(pid); }
        catch (ArgumentException) { return; } // Already exited.
        using (parent) Require(parent.WaitForExit(60000));
    }

    static void Status(FileStream log, string state, string detail)
    {
        try
        {
            byte[] bytes = Utf8.GetBytes(state + "\r\n" + detail + "\r\n");
            log.Position = 0;
            log.Write(bytes, 0, bytes.Length);
            log.SetLength(bytes.Length);
            log.Flush(true);
        }
        catch (IOException) { } // A full disk must not prevent rollback.
    }

    static int Install(string dir, string app, string token, int pid, string digest,
                       bool probe, FileStream log)
    {
        string candidate = Path.Combine(dir, "candidate");
        string previous = Path.Combine(dir, "previous");
        string ready = Path.Combine(dir, "ready");
        bool restart = false, backedUp = false, installed = false;
        Process child = null;
        string failure = "等待原进程退出失败";
        try
        {
            Status(log, "waiting", "等待原进程退出。");
            WaitForParent(pid);
            failure = "原应用目录异常";
            CheckTree(app, "", null, null);
            Plain(Path.Combine(app, Exe), false);
            restart = !probe;

            Status(log, "verifying", "正在校验更新文件。");
            failure = "更新文件校验失败";
            RequireAbsent(previous);
            RequireAbsent(ready);
            var expected = ReadIndex(Path.Combine(dir, "index.json"), digest);
            Require(CheckTree(candidate, "", expected, null) == expected.Count);

            Status(log, "installing", "正在切换应用目录。若意外断电且上级目录缺少“应用”，请在退出全部进程后将本目录的 previous 移至上一级并改名为“应用”。");
            failure = "无法切换应用目录，请关闭占用文件的程序";
            Move(app, previous);
            backedUp = true;
            Move(candidate, app);
            installed = true;

            // Windows requires closed files for directory moves. Recheck the actual
            // installation and hold read handles against replacement through launch.
            failure = "切换后校验失败";
            var held = new List<FileStream>();
            try
            {
                Require(CheckTree(app, "", expected, held) == expected.Count);
                RequireAbsent(ready);
                failure = "新版启动失败";
                child = Launch(app, "--apt-confirm=" + token + (probe ? " --apt-probe" : ""));
            }
            finally { foreach (FileStream file in held) file.Dispose(); }

            Status(log, "confirming", "正在等待新版窗口就绪。");
            failure = "新版未确认就绪";
            Stopwatch wait = Stopwatch.StartNew();
            while (!Ready(ready, token))
            {
                if (child.WaitForExit(150) || wait.ElapsedMilliseconds >= 60000)
                {
                    Require(Ready(ready, token)); // A hidden probe may exit immediately.
                    break;
                }
            }
            Status(log, "confirmed", "更新成功。原应用保留在本目录的 previous 文件夹中。");
            return 0;
        }
        catch (Exception)
        {
            // Never look up a process by name or terminate the supplied parent PID.
            if (child != null)
            {
                try { if (!child.HasExited) { child.Kill(); child.WaitForExit(5000); } }
                catch (Exception) { } // Attempt restoration even if the child already exited.
            }
            if (backedUp)
            {
                try
                {
                    if (installed) Move(app, candidate);
                    Move(previous, app);
                }
                catch (Exception)
                {
                    Status(log, "recovery-required", failure + "，自动恢复受阻。请关闭所有 AI公寓进程，"
                        + "另存现有“应用”目录，将本目录的 previous 移至上一级并改名为“应用”。请保留个人数据目录。");
                    return 3;
                }
            }
            string detail = failure + (backedUp ? "，已恢复原版。" : "，未替换原版。");
            if (restart)
            {
                try { Launch(app, "").Dispose(); }
                catch (Exception) { detail += "请手动启动原版。"; }
            }
            Status(log, backedUp ? "rolled-back" : "failed", detail);
            return backedUp ? 2 : 1;
        }
        finally { if (child != null) child.Dispose(); }
    }

    static int Main(string[] args)
    {
        try
        {
            int pid;
            bool probe = args.Length == 3 && args[2] == "on-exit";
            if ((!probe && args.Length != 2) || !int.TryParse(args[0], out pid) ||
                pid <= 0 || pid == Process.GetCurrentProcess().Id || !Regex.IsMatch(args[1], Digest))
                return 1;

            string self = Assembly.GetExecutingAssembly().Location;
            Require(Path.GetFileName(self) == "Updater.exe");
            Plain(self, false);
            DirectoryInfo dir = new FileInfo(self).Directory;
            var match = Regex.Match(dir.Name, @"\A\.apt-update-([a-f0-9]{32})\z");
            Require(match.Success && dir.Parent != null);
            for (DirectoryInfo at = dir; at != null; at = at.Parent) Plain(at.FullName, true);
            Directory.SetCurrentDirectory(dir.FullName);
            string app = Path.Combine(dir.Parent.FullName, "应用");
            string key = Hash(new MemoryStream(Utf8.GetBytes(app.ToUpperInvariant())));
            using (var log = new FileStream(Path.Combine(dir.FullName, "status.txt"),
                    FileMode.CreateNew, FileAccess.Write, FileShare.Read))
            using (var mutex = new Mutex(false, @"Local\AIApartmentUpdate-" + key))
            {
                bool acquired;
                try { acquired = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired)
                {
                    Status(log, "failed", "另一个更新正在进行。");
                    return 1;
                }
                try { return Install(dir.FullName, app, match.Groups[1].Value, pid, args[1], probe, log); }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception) { return 1; } // Invalid invocation or unsafe transaction location.
    }
}
