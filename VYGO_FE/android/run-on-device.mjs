import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const androidDir = import.meta.dirname
const repoRoot = resolve(androidDir, '..', '..')
const localTools = join(repoRoot, '.tmp')
const windows = process.platform === 'win32'
const adbName = windows ? 'adb.exe' : 'adb'
const javaName = windows ? 'java.exe' : 'java'
const port = 5174
const appOrigin = `http://127.0.0.1:${port}`
const apk = join(repoRoot, '.local', 'vygo-android-build', 'app', 'outputs', 'apk', 'debug', 'app-debug.apk')

function run(command, args, options = {}) {
  const { capture = false, ...spawnOptions } = options
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    ...spawnOptions,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || result.stdout?.trim() || `${command} exited with code ${result.status}.`)
  }
  return result.stdout?.trim()
}

function buildEnvironment(sdkHome) {
  const env = { ...process.env, ANDROID_HOME: sdkHome }
  if (env.ANDROID_SDK_ROOT) env.ANDROID_SDK_ROOT = sdkHome

  const localJdks = join(localTools, 'vygo-jdk')
  if (!env.JAVA_HOME && existsSync(localJdks)) {
    const localJava = readdirSync(localJdks, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(localJdks, entry.name))
      .find((dir) => existsSync(join(dir, 'bin', javaName)))
    if (localJava) env.JAVA_HOME = localJava
  }
  const localAndroidUser = join(localTools, 'vygo-android-user')
  if (!env.ANDROID_USER_HOME && existsSync(localAndroidUser)) env.ANDROID_USER_HOME = localAndroidUser
  return env
}

function runOnDevice() {
  console.log('Đang kiểm tra thiết bị Android qua USB...')
  const sdkHome = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    join(localTools, 'vygo-android-sdk'),
    windows && process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    process.platform === 'darwin' && join(homedir(), 'Library', 'Android', 'sdk'),
    !windows && join(homedir(), 'Android', 'Sdk'),
  ].find((dir) => dir && existsSync(join(dir, 'platform-tools', adbName)))
  if (!sdkHome) throw new Error('Chưa tìm thấy Android SDK Platform-Tools. Kiểm tra lại ANDROID_HOME.')
  const adb = join(sdkHome, 'platform-tools', adbName)

  let serial
  try {
    serial = run(adb, ['-d', 'get-serialno'], { capture: true, timeout: 10_000 })
    const state = run(adb, ['-s', serial, 'get-state'], { capture: true, timeout: 10_000 })
    if (state !== 'device') throw new Error(`ADB reports state ${state}.`)
  } catch (error) {
    throw new Error(
      `Chưa kết nối được điện thoại qua ADB. Kiểm tra cáp và quyền gỡ lỗi USB, rồi chạy lại. (${error.message})`,
    )
  }

  console.log('Đã kết nối điện thoại. Đang build APK VYGO...')
  const gradleArgs = ['--console=plain', ':app:assembleDebug', `-PvygoWebOrigin=${appOrigin}`]
  const options = { cwd: androidDir, env: buildEnvironment(sdkHome) }
  if (windows) run('cmd.exe', ['/d', '/c', '.\\gradlew.bat', ...gradleArgs], options)
  else run('sh', ['./gradlew', ...gradleArgs], options)
  if (!existsSync(apk)) throw new Error(`Gradle chưa tạo APK tại ${apk}.`)

  const device = ['-s', serial]
  run(adb, [...device, 'reverse', `tcp:${port}`, `tcp:${port}`])
  console.log('Đang cài APK VYGO trên điện thoại...')
  run(adb, [...device, 'install', '-r', apk])

  console.log('Đang mở VYGO...')
  const launch = run(
    adb,
    [...device, 'shell', 'am', 'start', '-W', '-n', 'vn.vygo.app.debug/vn.vygo.app.MainActivity'],
    {
      capture: true,
      timeout: 30_000,
    },
  )
  if (!/^Status: ok\s*$/m.test(launch)) throw new Error(`Android chưa xác nhận đã mở VYGO. ${launch}`)
  console.log(`VYGO đã mở trên Android. API kết nối qua cổng USB ${port}.`)
}

try {
  runOnDevice()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
