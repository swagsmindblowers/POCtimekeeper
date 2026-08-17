# Reads the accessibility tree of the currently focused window via Windows UI
# Automation (System.Windows.Automation — the .NET managed wrapper around the same
# IUIAutomation COM subsystem, ships with every Windows 10/11 install) and prints a
# single JSON line to stdout: { processName, windowTitle, texts: [...] }.
#
# Deliberately writes via [Console]::Out.Write rather than Write-Output — PowerShell's
# host formatter can line-wrap long output when there's no real console width (as when
# spawned headlessly via child_process), which would corrupt the JSON. Direct stdout
# write bypasses that entirely.
#
# Never throws uncaught: any failure is reported as {"error": "..."} on stdout so the
# Node side always gets parseable output.

$ErrorActionPreference = 'Stop'

$MaxElements = 300
$MaxDepth = 6
$MaxTextLength = 2000
$MaxTotalChars = 50000

function Write-JsonResult($obj) {
    $json = $obj | ConvertTo-Json -Depth 4 -Compress
    [Console]::Out.Write($json)
}

try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

    $focused = $null
    try {
        $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
    } catch {
        $focused = $null
    }

    if ($null -eq $focused) {
        Write-JsonResult @{ error = 'No focused UI Automation element' }
        exit 0
    }

    # Walk up from the focused control to its containing top-level window.
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $root = $focused
    $upSteps = 0
    while ($null -ne $root -and $upSteps -lt 25) {
        try {
            if ($root.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window) {
                break
            }
        } catch {
            break
        }
        $parent = $null
        try { $parent = $walker.GetParent($root) } catch { $parent = $null }
        if ($null -eq $parent) { break }
        $root = $parent
        $upSteps++
    }

    $windowTitle = $null
    try { $windowTitle = $root.Current.Name } catch { $windowTitle = $null }

    $processName = $null
    try {
        $targetProcessId = $root.Current.ProcessId
        $proc = Get-Process -Id $targetProcessId -ErrorAction Stop
        $processName = $proc.ProcessName
    } catch {
        $processName = $null
    }

    # Bounded breadth-first walk of the control tree — capped by element count and
    # depth so a huge/complex window (e.g. a big spreadsheet) can't run unbounded.
    $texts = [System.Collections.Generic.List[string]]::new()
    $totalChars = 0
    $visited = 0

    $queue = [System.Collections.Generic.Queue[object]]::new()
    $queue.Enqueue(@{ El = $root; Depth = 0 })

    while ($queue.Count -gt 0 -and $visited -lt $MaxElements -and $totalChars -lt $MaxTotalChars) {
        $node = $queue.Dequeue()
        $el = $node.El
        $depth = $node.Depth
        $visited++

        try {
            $name = $el.Current.Name
            if ($name -and $name.Trim().Length -gt 0) {
                $texts.Add($name)
                $totalChars += $name.Length
            }
        } catch {}

        try {
            $valuePattern = $null
            if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePattern)) {
                $val = $valuePattern.Current.Value
                if ($val -and $val.Trim().Length -gt 0) {
                    $trimmed = if ($val.Length -gt $MaxTextLength) { $val.Substring(0, $MaxTextLength) } else { $val }
                    $texts.Add($trimmed)
                    $totalChars += $trimmed.Length
                }
            }
        } catch {}

        try {
            $textPattern = $null
            if ($el.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$textPattern)) {
                $text = $textPattern.DocumentRange.GetText($MaxTextLength)
                if ($text -and $text.Trim().Length -gt 0) {
                    $texts.Add($text)
                    $totalChars += $text.Length
                }
            }
        } catch {}

        if ($depth -lt $MaxDepth) {
            try {
                $child = $walker.GetFirstChild($el)
                while ($null -ne $child) {
                    $queue.Enqueue(@{ El = $child; Depth = $depth + 1 })
                    $child = $walker.GetNextSibling($child)
                }
            } catch {}
        }
    }

    Write-JsonResult @{
        processName = $processName
        windowTitle = $windowTitle
        texts       = @($texts)
    }
} catch {
    Write-JsonResult @{ error = $_.Exception.Message }
}
