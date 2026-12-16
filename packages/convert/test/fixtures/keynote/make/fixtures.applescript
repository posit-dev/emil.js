-- Builds one single-feature fixture, saves it, and exports Keynote's own PNG per visible slide
-- (so nothing ever has to be reopened). Driven by build-fixtures.mjs:
--   osascript fixtures.applescript <name> <out.key> <export-dir> <assets-dir>
-- Each handler adds the one feature its fixture is named for to a fresh Basic White document.

on run argv
	set fixtureName to item 1 of argv
	set outKey to item 2 of argv
	set exportDir to item 3 of argv
	set assetsDir to item 4 of argv
	do shell script "mkdir -p " & quoted form of exportDir
	tell application "Keynote"
		if fixtureName is "size-16x9" then
			set d to make new document with properties {document theme:theme "Basic White", width:1920, height:1080}
		else
			set d to make new document with properties {document theme:theme "Basic White"}
		end if
		if fixtureName is "size-16x9" then
			my build_text(d, "Sixteen by nine", "Wide canvas")
		else if fixtureName is "text-basic" then
			my build_text(d, "Title text", "Body text")
		else if fixtureName is "text-runs" then
			my build_runs(d)
		else if fixtureName is "bullets" then
			my build_bullets(d)
		else if fixtureName is "textbox" then
			my build_textbox(d)
		else if fixtureName is "shapes" then
			my build_shapes(d)
		else if fixtureName is "image" then
			my build_image(d, assetsDir)
		else if fixtureName is "table" then
			my build_table(d)
		else if fixtureName is "notes" then
			my build_notes(d)
		else if fixtureName is "layouts" then
			my build_layouts(d)
		else if fixtureName is "transition" then
			my build_transition(d)
		else
			error "unknown fixture " & fixtureName
		end if
		save d in (POSIX file outKey)
		export d to (POSIX file exportDir) as slide images with properties {image format:PNG, skipped slides:true}
		close d saving no
	end tell
end run

on build_text(d, t, b)
	tell application "Keynote"
		tell d
			set object text of default title item of slide 1 to t
			set object text of default body item of slide 1 to b
		end tell
	end tell
end build_text

on build_runs(d)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Title & Bullets"
			set object text of default title item of s to "Runs"
			set object text of default body item of s to "plain bold italic red large"
			tell object text of default body item of s
				set font of characters 7 thru 10 to "Helvetica-Bold"
				set font of characters 12 thru 17 to "Helvetica-Oblique"
				set color of characters 19 thru 21 to {65535, 0, 0}
				set size of characters 23 thru 27 to 60
			end tell
		end tell
	end tell
end build_runs

on build_bullets(d)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Title & Bullets"
			set object text of default title item of s to "List"
			set object text of default body item of s to "First" & return & "Second" & return & "Third"
		end tell
	end tell
end build_bullets

on build_textbox(d)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Blank"
			tell s to make new text item with properties {object text:"Free text box", position:{300, 400}, width:420}
		end tell
	end tell
end build_textbox

on build_shapes(d)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Blank"
			tell s
				make new shape with properties {position:{100, 100}, width:300, height:200}
				make new shape with properties {position:{500, 300}, width:200, height:200}
			end tell
		end tell
	end tell
end build_shapes

on build_image(d, assetsDir)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Blank"
			tell s to make new image with properties {file:(POSIX file (assetsDir & "/photo.png")), position:{200, 150}, width:400, height:300, description:"A blue to orange gradient"}
		end tell
	end tell
end build_image

on build_table(d)
	tell application "Keynote"
		tell d
			set s to slide 1
			set base slide of s to slide layout "Blank"
			tell s to set t to make new table with properties {row count:3, column count:2, position:{150, 200}}
			tell t
				set value of cell 1 of row 1 to "Name"
				set value of cell 2 of row 1 to "Score"
				set value of cell 1 of row 2 to "Ada"
				set value of cell 2 of row 2 to 9
				set value of cell 1 of row 3 to "Bo"
				set value of cell 2 of row 3 to 7
			end tell
		end tell
	end tell
end build_table

on build_notes(d)
	tell application "Keynote"
		tell d
			set object text of default title item of slide 1 to "With notes"
			set object text of default body item of slide 1 to "Look in the notes"
			set presenter notes of slide 1 to "These are the speaker notes."
		end tell
	end tell
end build_notes

on build_layouts(d)
	tell application "Keynote"
		tell d
			set object text of default title item of slide 1 to "Title layout"
			set object text of default body item of slide 1 to "Subtitle"
			repeat with n in {"Section", "Title Only", "Statement", "Quote", "Blank"}
				set s to make new slide with properties {base slide:slide layout (n as text)}
			end repeat
		end tell
	end tell
end build_layouts

on build_transition(d)
	tell application "Keynote"
		tell d
			set object text of default title item of slide 1 to "One"
			set s2 to make new slide with properties {base slide:slide layout "Title"}
			set object text of default title item of s2 to "Two"
			set transition properties of s2 to {transition effect:dissolve, transition duration:1.5, automatic transition:false}
		end tell
	end tell
end build_transition
