<#
.SYNOPSIS
  Apply a multi-size ICO to a staged, unsigned Windows Electron executable.
.DESCRIPTION
  Uses the stock Electron resource layout (group 1, language 1033).
  No network, package cache or external resource editor is required.
  Patch a standalone copy before signing. The input executable is replaced
  only after the new resources are read back and checked.
.EXAMPLE
  .\patch-icon.ps1 -Exe .\dist\AI公寓.exe -Icon .\icon\apartment.ico
.EXAMPLE
  .\patch-icon.ps1 .\dist\AI公寓.exe .\icon\apartment.ico -ProductName 'AI Apartment' -Version 1.4.0 -CompanyName 'AI Apartment'
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory,Position=0)][ValidateNotNullOrEmpty()][string]$Exe,
    [Parameter(Mandatory,Position=1)][ValidateNotNullOrEmpty()][string]$Icon,
    [ValidateLength(1,120)][string]$ProductName,
    [ValidatePattern('^\d+\.\d+\.\d+(\.\d+)?$')][string]$Version,
    [ValidateLength(1,120)][string]$CompanyName
)
$ErrorActionPreference = 'Stop'
$target = Get-Item -LiteralPath $Exe
$image = Get-Item -LiteralPath $Icon
if ($target.Extension -ne '.exe' -or $image.Extension -ne '.ico' -or
    $target.PSIsContainer -or $image.PSIsContainer) { throw 'Expected an EXE and an ICO file.' }
if ($image.Length -gt 16MB) { throw 'Icon file too large.' }
if (-not ('CabinBuild.WinResources' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.ComponentModel;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace CabinBuild {
public static class WinResources {
    const ushort Lang = 1033;
    const int Icon = 3, Group = 14, VersionInfo = 16;

    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr LoadLibraryEx(string name, IntPtr file, uint flags);
    [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr lib);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr FindResourceEx(IntPtr lib, IntPtr type, IntPtr id, ushort lang);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint SizeofResource(IntPtr lib, IntPtr info);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr LoadResource(IntPtr lib, IntPtr info);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr LockResource(IntPtr data);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr BeginUpdateResource(string path, bool deleteAll);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool UpdateResource(IntPtr handle, IntPtr type, IntPtr id, ushort lang, byte[] data, int length);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool EndUpdateResource(IntPtr handle, bool discard);

    static IntPtr Check(IntPtr ptr) {
        if (ptr == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        return ptr;
    }
    static byte[] Read(IntPtr lib, int type, int id) {
        IntPtr info = Check(FindResourceEx(lib, (IntPtr)type, (IntPtr)id, Lang));
        byte[] data = new byte[SizeofResource(lib, info)];
        Marshal.Copy(Check(LockResource(Check(LoadResource(lib, info)))), data, 0, data.Length);
        return data;
    }
    static void Write(IntPtr handle, int type, int id, byte[] data) {
        if (!UpdateResource(handle, (IntPtr)type, (IntPtr)id, Lang, data, data == null ? 0 : data.Length))
            throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    static int U16(byte[] b, int off) { return BitConverter.ToUInt16(b, off); }
    static void Put16(byte[] b, int off, int n) {
        Buffer.BlockCopy(BitConverter.GetBytes(checked((ushort)n)), 0, b, off, 2);
    }
    static int Align(int n) { return (n + 3) & ~3; }

    // Rebuild only length/alignment and the requested values, preserving
    // copyright, additional Electron strings, language and version flags.
    static byte[] EditBlock(byte[] b, int offset, Dictionary<string,string> fields, int[] vs, int depth) {
        int end = offset + U16(b, offset), length = U16(b, offset+2), type = U16(b, offset+4);
        if (depth > 6 || end > b.Length || end < offset+8) throw new InvalidDataException("Invalid VERSIONINFO.");
        int p = offset + 6;
        while (p+1 < end && U16(b,p) != 0) p += 2;
        string key = Encoding.Unicode.GetString(b, offset+6, p-offset-6);
        p = Align(p+2);
        byte[] data = new byte[length * (type == 1 ? 2 : 1)];
        Buffer.BlockCopy(b,p,data,0,data.Length);
        p = Align(p+data.Length);
        if (type == 1 && fields.ContainsKey(key)) {
            data = Encoding.Unicode.GetBytes(fields[key] + "\0");
            length = data.Length/2;
        }
        if (key == "VS_VERSION_INFO" && vs != null) {
            if (data.Length < 52 || BitConverter.ToUInt32(data,0) != 0xFEEF04BD) throw new InvalidDataException("Missing fixed version.");
            foreach (int q in new int[]{8,16}) {
                Put16(data,q,vs[1]); Put16(data,q+2,vs[0]);
                Put16(data,q+4,vs[3]); Put16(data,q+6,vs[2]);
            }
        }
        using (var w = new BinaryWriter(new MemoryStream())) {
            w.Write((ushort)0); w.Write((ushort)length); w.Write((ushort)type);
            w.Write(Encoding.Unicode.GetBytes(key + "\0"));
            while (w.BaseStream.Position % 4 != 0) w.Write((byte)0);
            w.Write(data);
            while (p+6 <= end) {
                while (w.BaseStream.Position % 4 != 0) w.Write((byte)0);
                w.Write(EditBlock(b,p,fields,vs,depth+1));
                p = Align(p + U16(b,p));
            }
            byte[] result = ((MemoryStream)w.BaseStream).ToArray();
            Put16(result,0,result.Length);
            return result;
        }
    }

    public static int Patch(string path, string fileName, byte[] ico, string name, string version, string company) {
        if (ico.Length < 22 || U16(ico,0) != 0 || U16(ico,2) != 1) throw new InvalidDataException("Invalid ICO header.");
        int count = U16(ico,4);
        if (count < 1 || count > 256 || ico.Length < 6+16*count) throw new InvalidDataException("Invalid ICO directory.");
        byte[] group = new byte[6+14*count];
        byte[][] images = new byte[count][];
        Buffer.BlockCopy(ico,0,group,0,6);
        for (int i=0; i<count; i++) {
            int src=6+16*i, dst=6+14*i, size=BitConverter.ToInt32(ico,src+8), pos=BitConverter.ToInt32(ico,src+12);
            if (pos < 6+16*count || size < 16 || pos > ico.Length-size) throw new InvalidDataException("Invalid ICO frame.");
            images[i] = new byte[size];
            Buffer.BlockCopy(ico,pos,images[i],0,size);
            Buffer.BlockCopy(ico,src,group,dst,12);
            Put16(group,dst+12,i+1);
        }

        int oldCount;
        byte[] meta = null;
        // Map the executable as resources only; no program code is run.
        IntPtr lib = Check(LoadLibraryEx(path,IntPtr.Zero,0x22));
        try {
            byte[] old = Read(lib,Group,1);
            oldCount = U16(old,4);
            if (old.Length != 6+14*oldCount) throw new InvalidDataException("Unexpected icon group.");
            for (int i=0; i<oldCount; i++) if (U16(old,18+14*i) != i+1)
                throw new InvalidDataException("Expected Electron icon IDs 1..n.");
            var fields = new Dictionary<string,string>();
            int[] vs = null;
            if (!String.IsNullOrEmpty(name)) {
                fields["ProductName"] = fields["FileDescription"] = name;
                fields["InternalName"] = Path.GetFileNameWithoutExtension(fileName);
                fields["OriginalFilename"] = fileName;
            }
            if (!String.IsNullOrEmpty(company)) fields["CompanyName"] = company;
            if (!String.IsNullOrEmpty(version)) {
                fields["ProductVersion"] = fields["FileVersion"] = version;
                vs = Array.ConvertAll(version.Split('.'), Int32.Parse);
                Array.Resize(ref vs,4);
            }
            if (fields.Count > 0) meta = EditBlock(Read(lib,VersionInfo,1),0,fields,vs,0);
        } finally { FreeLibrary(lib); }

        IntPtr edit = Check(BeginUpdateResource(path,false));
        try {
            for (int i=0; i<count; i++) Write(edit,Icon,i+1,images[i]);
            for (int i=count; i<oldCount; i++) Write(edit,Icon,i+1,null);
            Write(edit,Group,1,group);
            if (meta != null) Write(edit,VersionInfo,1,meta);
        } catch { EndUpdateResource(edit,true); throw; }
        if (!EndUpdateResource(edit,false)) throw new Win32Exception(Marshal.GetLastWin32Error());

        lib = Check(LoadLibraryEx(path,IntPtr.Zero,0x22));
        try {
            Verify(group,Read(lib,Group,1));
            for (int i=0; i<count; i++) Verify(images[i],Read(lib,Icon,i+1));
            if (meta != null) Verify(meta,Read(lib,VersionInfo,1));
        } finally { FreeLibrary(lib); }
        return count;
    }
    static void Verify(byte[] a, byte[] b) {
        if (a.Length == b.Length) {
            int i=0;
            while (i<a.Length && a[i]==b[i]) i++;
            if (i==a.Length) return;
        }
        throw new IOException("Resource verification failed.");
    }
}
}
'@
}

$tmp = Join-Path $target.DirectoryName ([IO.Path]::GetRandomFileName() + '.exe')
[IO.File]::Copy($target.FullName, $tmp)
try {
    $count = [CabinBuild.WinResources]::Patch($tmp, $target.Name, [IO.File]::ReadAllBytes($image.FullName), $ProductName, $Version, $CompanyName)
    [IO.File]::Replace($tmp, $target.FullName, [NullString]::Value)
    Write-Output "Verified $count frames in $($target.FullName)"
} finally {
    if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
}
