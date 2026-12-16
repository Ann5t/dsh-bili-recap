import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { measure } from './timing.js'

// Only fixed commands. File names arrive as data, never as shell source.
const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hans-CN'))
if(!$engine){$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()}
$method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1} | Select-Object -First 1
function Wait-Operation($op,$type){
 $task=$method.MakeGenericMethod($type).Invoke($null,@($op))
 $task.GetAwaiter().GetResult()
}
$paths=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine())) | ConvertFrom-Json
foreach($path in $paths){
 $stream=$null
 $bitmap=$null
 try{
 $file=Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
 $stream=Wait-Operation ($file.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
 $decoder=Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
 $bitmap=Wait-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
 $result=Wait-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
 ConvertTo-Json -Compress -InputObject @($result.Lines | ForEach-Object {$_.Text})
 }catch{'[]'}finally{if($bitmap){$bitmap.Dispose()};if($stream){$stream.Dispose()}}
}
`
export async function readLabels(paths, signal) {
  if (process.platform !== 'win32' || !paths.length || !process.env.SystemRoot) return []
  return measure(
    'visual',
    () =>
      new Promise((resolve) => {
        const exe = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
        const p = spawn(exe, ['-NonInteractive', '-NoProfile', '-Command', script], {
          windowsHide: true,
          signal,
          timeout: 15000,
          stdio: ['pipe', 'pipe', 'ignore'],
        })
        let out = ''
        p.stdout.setEncoding('utf8')
        p.stdout.on('data', (s) => {
          out += s
          if (out.length > 256000) p.kill()
        })
        p.on('error', () => resolve([]))
        p.stdin.on('error', () => resolve([]))
        p.on('close', (code) => {
          if (code) return resolve([])
          try {
            const lines = out.trim().split(/\r?\n/).map(JSON.parse)
            resolve(lines.length === paths.length ? lines : [])
          } catch {
            resolve([])
          }
        })
        p.stdin.end(Buffer.from(JSON.stringify(paths)).toString('base64') + '\n')
      }),
  )
}
