-- Fixture: three slides, the second one skipped (hidden). Usage: osascript hidden-slide.applescript <out.key>
on run argv
	set outPath to item 1 of argv
	tell application "Keynote"
		set d to make new document with properties {document theme:theme "Basic White"}
		tell d
			set object text of default title item of slide 1 to "Visible one"
			set object text of default body item of slide 1 to "First"
			set s2 to make new slide with properties {base slide:slide layout "Title & Bullets"}
			set object text of default title item of s2 to "Hidden two"
			set object text of default body item of s2 to "Second"
			set skipped of s2 to true
			set s3 to make new slide with properties {base slide:slide layout "Title & Bullets"}
			set object text of default title item of s3 to "Visible three"
			set object text of default body item of s3 to "Third"
		end tell
		save d in (POSIX file outPath)
		close d saving no
	end tell
end run
