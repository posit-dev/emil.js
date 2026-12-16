-- Export a .key as one PNG per slide (skipped slides excluded), at the document's native size.
-- Note: `skipped slides:true` is what EXCLUDES skipped slides (false gave one blank image), so
-- compare.mjs checks the exported count against the number of visible slides.
-- Usage: osascript export-slides.applescript <in.key> <out-dir>
on run argv
	set inPath to item 1 of argv
	set outDir to item 2 of argv
	do shell script "mkdir -p " & quoted form of outDir
	tell application "Keynote"
		open (POSIX file inPath)
		repeat 60 times
			if (count of documents) > 0 then exit repeat
			delay 0.5
		end repeat
		delay 1
		set d to front document
		export d to (POSIX file outDir) as slide images with properties {image format:PNG, skipped slides:true}
		close d saving no
	end tell
end run
