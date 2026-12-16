param([switch]$시험기기)
$ErrorActionPreference = 'Stop'
$adb = Join-Path $env:LOCALAPPDATA 'Android/Sdk/platform-tools/adb.exe'
$device = if ($시험기기) { 'emulator-5554' } else { $env:ANDROID_SERIAL }
$package = if ($시험기기) { 'com.keepioo.app.sixcheck1215' } else { 'com.keepioo.app' }

# 앱을 실행하거나 광고를 요청하지 않고 남아 있는 해당 앱의 광고 기록만 읽는다.
function Read-KeepioDevice {
    $target = if ($device) { @("-s", $device) } else { @("-d") }
    $output = & $adb @target shell @args
    if ($LASTEXITCODE -ne 0) { throw '기기 조회 실패. 연결 상태를 확인하세요.' }
    return $output
}
function Read-InstalledIdentity {
    $line = Read-KeepioDevice pm list packages -U --user 0 $package
    if ("$line" -notmatch ('^package:' + [regex]::Escape($package) + ' uid:(\d+)$')) {
        throw '설치된 앱을 한 개로 확인하지 못했습니다.'
    }
    $appUid = $Matches[1]
    $details = (Read-KeepioDevice dumpsys package $package) -join "`n"
    if (!$시험기기 -and $details -notmatch 'installerPackageName=com\.android\.vending\s') {
        throw '구글 플레이 설치 출처를 확인하지 못했습니다.'
    }
    if ($details -notmatch 'versionCode=(\d+)\s') { throw '버전 번호 확인 실패' }
    $version = $Matches[1]
    if ($details -notmatch 'lastUpdateTime=([0-9-]+ [0-9:]+)') { throw '업데이트 시각 확인 실패' }
    return [pscustomobject]@{번호=$appUid; 버전=$version; 갱신=$Matches[1]}
}
$app = Read-InstalledIdentity
$zone = Read-KeepioDevice getprop persist.sys.timezone
$logs = Read-KeepioDevice logcat "--uid=$($app.번호)" -d -v threadtime -v year -s KeepioAds
$after = Read-InstalledIdentity
if ($app.번호 -ne $after.번호 -or $app.버전 -ne $after.버전 -or $app.갱신 -ne $after.갱신) {
    throw '조회 도중 앱이 변경돼 집계를 중단했습니다.'
}
$scope = if ($시험기기) { '시험 광고 전용' } elseif ($app.버전 -eq '11') { '1.9 설치본' } else { '1.9 실적에서 제외' }
Write-Output "$scope / 코드 $($app.버전) / 갱신 $($app.갱신) / 기기 시간대 $zone"
$events = foreach ($line in $logs) {
    if ($line -notmatch '^([0-9-]+ [0-9:]+)\.\d+\s+\d+\s+\d+\s+[IW]\s+KeepioAds:\s+([a-z_]+|전면(?: 불러오기| 표시)?) (요청|배정|노출|종료후노출|닫기|응답전종료|노출전종료|실패 [\w.-]+ -?\d+)\s*$') { continue }
    # 업데이트와 같은 초에 남은 기록은 버전을 구분하기 어려워 제외한다.
    if ([string]::CompareOrdinal($Matches[1], $app.갱신) -le 0) { continue }
    [pscustomobject]@{시각=$Matches[1]; 위치=$Matches[2]; 결과=$Matches[3]}
}
if (!$events) { Write-Output '분류 가능한 기록 없음. 요청이나 실패가 없었다는 뜻은 아닙니다.'; return }
# 자동 갱신 및 기록 소실이 있을 수 있어 이 횟수로 배정률이나 수익을 추정하지 않는다.
$events | Group-Object 위치,결과 | ForEach-Object {
    [pscustomobject]@{위치=$_.Group[0].위치; 결과=$_.Group[0].결과; 횟수=$_.Count; 마지막=$_.Group[-1].시각}
}
