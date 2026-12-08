<?php
declare(strict_types=1);

/**
 * APC Academic Management System — Real CHED CMO Parser & Validator
 *
 * Parses real Philippine CHED Memorandum Order (CMO) inputs:
 *   1. Digital CHED CMO PDFs (binary FlateDecode stream extractor + PDF.js line text)
 *   2. Pasted CHED Article V curriculum / summary-of-units tables
 *   3. RFC-4180 CSV / TSV / Pipe-delimited spreadsheets
 *   4. Structured JSON snapshots
 *
 * Returns structured items, detected CMO metadata, Student Outcomes,
 * and strict line-by-line errors[] and warnings[] (zero silent failures).
 */

function ched_normalize_cat_id(string $classification, string $explicitCatId = ''): string {
    $valid = ['cat-core', 'cat-eng', 'cat-gened', 'cat-allied', 'cat-elec', 'cat-inst'];
    if ($explicitCatId !== '' && in_array($explicitCatId, $valid, true)) {
        return $explicitCatId;
    }
    $lower = strtolower($classification);
    if (preg_match('/\b(general education|gen\.?\s*ed|ge\s+core|ge\s+elective)\b/', $lower)) return 'cat-gened';
    if (preg_match('/\b(pe|p\.e\.|physical education|nstp|mandated|institutional|pathfit)\b/', $lower)) return 'cat-inst';
    if (preg_match('/\b(math|mathematics|natural|physical science|basic engineering|common computing)\b/', $lower)) return 'cat-eng';
    if (preg_match('/\b(allied|common business|business core|foundation|graphics & history)\b/', $lower)) return 'cat-allied';
    if (preg_match('/\b(elective|specialization|track|cognate)\b/', $lower)) return 'cat-elec';
    return 'cat-core';
}

function ched_detect_program_code(string $text): ?string {
    $map = [
        'computer engineering' => 'BSCpE',
        'bscpe' => 'BSCpE',
        'civil engineering' => 'BSCE',
        'bsce' => 'BSCE',
        'electronics engineering' => 'BSECE',
        'bsece' => 'BSECE',
        'computer science' => 'BSCS',
        'bscs' => 'BSCS',
        'information technology' => 'BSIT',
        'bsit' => 'BSIT',
        'associate in computer technology' => 'ACT',
        'management accounting' => 'BSMA',
        'bsma' => 'BSMA',
        'accountancy' => 'BSA',
        'financial management' => 'BSFM',
        'finance management' => 'BSFM',
        'business administration' => 'BSBA',
        'bsba' => 'BSBA',
        'tourism management' => 'BSTM',
        'bstm' => 'BSTM',
        'multimedia arts' => 'BMMA',
        'bmma' => 'BMMA',
        'psychology' => 'BAPsych',
        'bapsych' => 'BAPsych',
        'architecture' => 'BSArch',
        'bsarch' => 'BSArch',
    ];
    $lower = strtolower($text);
    foreach ($map as $needle => $code) {
        if (str_contains($lower, $needle)) {
            return $code;
        }
    }
    return null;
}

/**
 * Pure-PHP PDF text extractor for uncompressed & FlateDecode text streams.
 * Also detects scanned image-only PDFs cleanly.
 */
function ched_extract_text_from_pdf_bytes(string $pdfBytes): array {
    if (strlen($pdfBytes) < 100 || !str_starts_with($pdfBytes, '%PDF-')) {
        return ['ok' => false, 'code' => 'INVALID_PDF', 'error' => 'File does not start with a valid %PDF- header.', 'text' => '', 'pageCount' => 0];
    }

    $pageCount = preg_match_all('/\/Type\s*\/Page\b(?!s)/', $pdfBytes);
    $imageCount = preg_match_all('/\/Subtype\s*\/Image\b/', $pdfBytes);
    $chunks = [];

    if (preg_match_all('/<<(.*?)>>\s*stream\r?\n(.*?)\r?\nendstream/s', $pdfBytes, $matches, PREG_SET_ORDER)) {
        foreach ($matches as $m) {
            $dict = $m[1];
            $stream = $m[2];
            if (stripos($dict, '/FlateDecode') !== false && function_exists('gzuncompress')) {
                $decoded = @gzuncompress($stream);
                if ($decoded === false) {
                    $decoded = @gzinflate(substr($stream, 2));
                }
                if ($decoded === false) continue;
                $stream = $decoded;
            }
            if (!str_contains($stream, 'BT') || (!str_contains($stream, 'Tj') && !str_contains($stream, 'TJ'))) {
                continue;
            }
            // Extract BT ... ET text blocks preserving PDF line breaks (Td/TD/T*/Tm) and column gaps
            if (preg_match_all('/BT(.*?)ET/s', $stream, $blocks)) {
                foreach ($blocks[1] as $blk) {
                    $lineText = '';
                    $prevTmY = null;
                    if (preg_match_all('/\((?:\\\\.|[^\\\\)])*\)\s*Tj|\[(.*?)\]\s*TJ|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|T\*|(?:(?:-?\d+(?:\.\d+)?)\s+){4}(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm/s', $blk, $ops, PREG_SET_ORDER)) {
                        foreach ($ops as $op) {
                            $tok = $op[0];
                            if (str_ends_with($tok, 'Tj')) {
                                $s = substr($tok, 1, strrpos($tok, ')') - 1);
                                $lineText .= ched_unescape_pdf_string($s);
                            } elseif (str_ends_with($tok, 'TJ')) {
                                if (preg_match_all('/\((?:\\\\.|[^\\\\)])*\)|(-?\d+(?:\.\d+)?)/', $op[1], $parts)) {
                                    foreach ($parts[0] as $p) {
                                        if (str_starts_with($p, '(')) {
                                            $lineText .= ched_unescape_pdf_string(substr($p, 1, -1));
                                        } elseif ((float)$p < -140) {
                                            $lineText .= '   '; // Column gap
                                        } elseif ((float)$p < -45) {
                                            $lineText .= ' ';
                                        }
                                    }
                                }
                            } elseif ($tok === 'T*') {
                                $lineText .= "\n";
                            } elseif (str_ends_with($tok, 'Td') || str_ends_with($tok, 'TD')) {
                                $dx = (float)($op[2] ?? 0);
                                $dy = (float)($op[3] ?? 0);
                                if (abs($dy) > 1.5) {
                                    $lineText .= "\n";
                                } elseif ($dx > 14 && $lineText !== '' && !str_ends_with($lineText, "\n")) {
                                    $lineText .= '   ';
                                }
                            } elseif (str_ends_with($tok, 'Tm')) {
                                $y = (float)($op[5] ?? 0);
                                if ($prevTmY !== null && abs($y - $prevTmY) > 2.5) {
                                    $lineText .= "\n";
                                } elseif ($prevTmY !== null && $lineText !== '' && !str_ends_with($lineText, "\n")) {
                                    $lineText .= '   ';
                                }
                                $prevTmY = $y;
                            }
                        }
                    }
                    $lineText = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $lineText));
                    if ($lineText !== '') {
                        $chunks[] = $lineText;
                    }
                }
            }
        }
    }

    $fullText = implode("\n", $chunks);
    $alphaChars = strlen(preg_replace('/[^A-Za-z0-9]/', '', $fullText));

    if ($alphaChars < 40) {
        $msg = $imageCount > 0
            ? "Scanned image-only PDF detected ({$pageCount} page(s), {$imageCount} embedded image(s), 0 selectable text). Run OCR on this CHED PDF or upload a text-selectable PDF / CSV / Excel file."
            : "PDF uses custom font encoding (CID/ToUnicode) that could not be extracted cleanly server-side ({$pageCount} page(s)). Upload via the browser PDF importer (PDF.js) or paste the CMO table text.";
        return ['ok' => false, 'code' => 'SCANNED_OR_ENCODED_PDF', 'error' => $msg, 'text' => $fullText, 'pageCount' => $pageCount];
    }

    return ['ok' => true, 'text' => $fullText, 'pageCount' => max(1, $pageCount), 'charCount' => $alphaChars];
}

function ched_unescape_pdf_string(string $s): string {
    $s = str_replace(['\\n', '\\r', '\\t', '\\(', '\\)', '\\\\'], ["\n", "\r", "\t", '(', ')', '\\'], $s);
    $s = preg_replace_callback('/\\\\([0-7]{1,3})/', static fn($m) => chr(octdec($m[1])), $s);
    return (string)$s;
}

/**
 * Extract CMO metadata (reference, effective year, title, programCode) & Student Outcomes from CMO text.
 */
function ched_extract_cmo_metadata(string $rawText): array {
    $meta = [
        'cmoReference' => null,
        'effectiveYear' => null,
        'title' => null,
        'programCode' => null,
        'detectedProgramCode' => null,
        'statedGrandTotal' => null,
        'studentOutcomes' => [],
    ];

    // Detect CHED printed Grand Total / Total Units for cross-checking against parsed sum
    $grandTotal = null;
    $fallbackTotal = null;
    foreach (preg_split('/\r?\n/', $rawText) as $tl) {
        $tl = trim($tl);
        if ($tl === '') continue;
        if (preg_match('/^(?:grand\s+total|total\s+minimum\s+(?:credit\s+)?units?|total\s+number\s+of\s+units?|minimum\s+total\s+units?)\b[^0-9]{0,35}(\d+(?:\.\d+)?)\s*(?:units?|u\.?)?$/i', $tl, $tm)) {
            $v = (float)$tm[1];
            if ($v >= 50 && $v <= 260) $grandTotal = $v;
        } elseif (preg_match('/^(?:grand\s+total|total\s+units?|total)\b.*?\s(\d+(?:\.\d+)?)\s*(?:units?)?$/i', $tl, $tm)) {
            $v = (float)$tm[1];
            if ($v >= 50 && $v <= 260) {
                if (stripos($tl, 'grand') !== false) $grandTotal = $v;
                elseif ($fallbackTotal === null || $v > $fallbackTotal) $fallbackTotal = $v;
            }
        }
    }
    $meta['statedGrandTotal'] = $grandTotal !== null ? $grandTotal : $fallbackTotal;

    if (preg_match('/(?:CHED\s+)?(?:Memorandum\s+Order|CMO)\s*(?:No\.?\s*)?(\d{1,3})\s*,?\s*(?:Series\s+of|s\.?)\s*(\d{4})/i', $rawText, $m)) {
        $meta['cmoReference'] = "CHED CMO No. {$m[1]}, s. {$m[2]}";
        $meta['effectiveYear'] = (int)$m[2];
    }

    if (preg_match('/((?:Revised\s+)?Policies,\s*Standards\s+and\s+Guidelines\s+for[^\r\n]{5,180})/i', $rawText, $m)) {
        $meta['title'] = trim(preg_replace('/\s+/', ' ', $m[1]));
    }

    $detectedProg = ched_detect_program_code($meta['title'] ?: substr($rawText, 0, 2500));
    $meta['programCode'] = $detectedProg;
    $meta['detectedProgramCode'] = $detectedProg;

    // Extract Article IV lettered Student Outcomes if present (a) ... b) ...)
    if (preg_match_all('/^\s*\(?([a-m])[\)\.]\s+([A-Z][^\r\n]{20,260})/m', $rawText, $soMatches, PREG_SET_ORDER)) {
        $seenLetters = [];
        foreach ($soMatches as $sm) {
            $letter = strtolower($sm[1]);
            if (isset($seenLetters[$letter])) continue;
            $seenLetters[$letter] = true;
            $desc = trim(preg_replace('/\s+/', ' ', $sm[2]));
            $meta['studentOutcomes'][] = [
                'letterCode' => $letter,
                'code' => 'SO-' . $letter,
                'description' => $desc,
                'statement' => $desc,
            ];
        }
    }

    return $meta;
}

/**
 * Master CHED Parser & Validator:
 * Parses JSON, RFC-4180 CSV/TSV/Pipe, OR real CHED CMO PDF text with strict line-by-line
 * errors[], warnings[], duplicate checks, and lec/lab/unit formula validation.
 */
function ched_parse_and_validate(string $rawText, string $programCode = '', string $formatHint = 'auto'): array {
    $trimmed = trim($rawText);
    $errors = [];
    $warnings = [];
    $items = [];
    $meta = ched_extract_cmo_metadata($trimmed);
    $resolvedProg = $programCode !== '' ? $programCode : ($meta['programCode'] ?? 'BSCpE');

    if ($trimmed === '') {
        return [
            'ok' => false,
            'format' => 'empty',
            'metadata' => $meta,
            'items' => [],
            'errors' => [['line' => 0, 'code' => 'EMPTY_INPUT', 'message' => 'No CHED CMO content provided.', 'raw' => '']],
            'warnings' => [],
            'stats' => ['totalLines' => 0, 'parsedCount' => 0, 'totalUnits' => 0.0, 'errorCount' => 1, 'warningCount' => 0],
        ];
    }

    // 1. JSON Format
    if ($formatHint === 'json' || str_starts_with($trimmed, '[') || str_starts_with($trimmed, '{')) {
        $decoded = json_decode($trimmed, true);
        if (!is_array($decoded)) {
            return [
                'ok' => false,
                'format' => 'json',
                'metadata' => $meta,
                'items' => [],
                'errors' => [['line' => 1, 'code' => 'INVALID_JSON', 'message' => 'Invalid JSON syntax: ' . json_last_error_msg(), 'raw' => substr($trimmed, 0, 120)]],
                'warnings' => [],
                'stats' => ['totalLines' => 1, 'parsedCount' => 0, 'totalUnits' => 0.0, 'errorCount' => 1, 'warningCount' => 0],
            ];
        }
        if (isset($decoded['cmoReference'])) $meta['cmoReference'] = (string)$decoded['cmoReference'];
        if (isset($decoded['effectiveYear'])) $meta['effectiveYear'] = (int)$decoded['effectiveYear'];
        if (isset($decoded['title'])) $meta['title'] = (string)$decoded['title'];
        if (isset($decoded['programCode'])) $meta['programCode'] = (string)$decoded['programCode'];

        $arr = isset($decoded['benchmarks']) && is_array($decoded['benchmarks'])
            ? $decoded['benchmarks']
            : (isset($decoded['items']) && is_array($decoded['items']) ? $decoded['items'] : $decoded);

        foreach (array_values($arr) as $idx => $it) {
            $ln = $idx + 1;
            if (!is_array($it)) {
                $errors[] = ['line' => $ln, 'code' => 'INVALID_ITEM', 'message' => 'Expected JSON object for benchmark item.', 'raw' => json_encode($it)];
                continue;
            }
            $title = trim((string)($it['courseTitle'] ?? $it['title'] ?? ''));
            $unitsRaw = $it['minCreditUnits'] ?? $it['units'] ?? null;
            if ($title === '') {
                $errors[] = ['line' => $ln, 'code' => 'MISSING_TITLE', 'message' => 'Missing courseTitle/title.', 'raw' => json_encode($it)];
                continue;
            }
            if (!is_numeric($unitsRaw) || (float)$unitsRaw <= 0) {
                $errors[] = ['line' => $ln, 'code' => 'INVALID_UNITS', 'message' => "Invalid units for '{$title}': must be > 0.", 'raw' => json_encode($it)];
                continue;
            }
            $units = (float)$unitsRaw;
            $lec = is_numeric($it['minLecHours'] ?? $it['lec'] ?? null) ? (float)($it['minLecHours'] ?? $it['lec']) : $units;
            $lab = is_numeric($it['minLabHours'] ?? $it['lab'] ?? null) ? (float)($it['minLabHours'] ?? $it['lab']) : 0.0;
            $cls = trim((string)($it['courseClassification'] ?? $it['classification'] ?? 'Professional Core'));
            $catId = ched_normalize_cat_id($cls, (string)($it['categoryId'] ?? ''));
            $sec = in_array((string)($it['sectionGroup'] ?? ''), ['Technical', 'Non-Technical'], true)
                ? (string)$it['sectionGroup']
                : (in_array($catId, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : 'Technical');
            $items[] = [
                'line' => $ln,
                'courseTitle' => $title,
                'courseClassification' => $cls,
                'categoryId' => $catId,
                'sectionGroup' => $sec,
                'minLecHours' => $lec,
                'minLabHours' => $lab,
                'minCreditUnits' => $units,
                'programCode' => $resolvedProg,
                'notes' => (string)($it['notes'] ?? ''),
                'sortOrder' => count($items) + 1,
            ];
        }
        return ched_finalize_validation($items, $errors, $warnings, $meta, 'json', count($arr));
    }

    // 2. Detect Delimited Spreadsheet (CSV / TSV / Pipe) vs Freeform CHED PDF Text
    $lines = preg_split('/\r?\n/', $trimmed) ?: [];
    $delimitedCount = 0;
    $pipeCount = 0;
    $tabCount = 0;
    $commaCount = 0;
    foreach ($lines as $l) {
        $lt = trim($l);
        if ($lt === '' || str_starts_with($lt, '#')) continue;
        if (str_contains($lt, '|')) { $pipeCount++; $delimitedCount++; }
        elseif (str_contains($lt, "\t")) { $tabCount++; $delimitedCount++; }
        elseif (substr_count($lt, ',') >= 2) { $commaCount++; $delimitedCount++; }
    }

    $isDelimited = ($formatHint === 'csv' || $formatHint === 'tsv')
        || ($formatHint === 'auto' && $delimitedCount >= max(2, (int)(count($lines) * 0.35)));

    $currentSection = 'Technical';
    $currentClassification = 'Professional Core';

    if ($isDelimited) {
        $delim = $pipeCount >= max($tabCount, $commaCount) ? '|' : ($tabCount >= $commaCount ? "\t" : ',');
        $fmtName = $delim === '|' ? 'pipe' : ($delim === "\t" ? 'tsv' : 'csv');

        foreach ($lines as $idx => $rawLine) {
            $ln = $idx + 1;
            $line = trim($rawLine);
            if ($line === '' || str_starts_with($line, '#')) continue;

            // RFC-4180 CSV/TSV/Pipe parsing (handles quoted commas cleanly!)
            $cols = array_map('trim', str_getcsv($line, $delim, '"', '\\'));
            $n = count($cols);

            // Detect header row cleanly
            if ($ln <= 3 && preg_match('/^(course|title|subject|classification|category|section)/i', $cols[0]) && !is_numeric($cols[$n - 1])) {
                continue;
            }
            // Skip subtotal / grand total rows
            if (preg_match('/^(sub-?total|grand\s+total|total\s+units?)/i', $cols[0])) {
                continue;
            }
            if ($n < 2) {
                $errors[] = ['line' => $ln, 'code' => 'TOO_FEW_COLUMNS', 'message' => "Expected at least 3 columns (Title, Classification, Units or Title, Lec, Lab, Units), found {$n}.", 'raw' => $line];
                continue;
            }

            if ($n === 2) {
                if (is_numeric($cols[1])) {
                    $title = $cols[0];
                    $classification = $cols[0];
                    $lecRaw = $cols[1];
                    $labRaw = '0';
                    $unitsRaw = $cols[1];
                } else {
                    $errors[] = ['line' => $ln, 'code' => 'TOO_FEW_COLUMNS', 'message' => "Expected numeric units or full columns (Title, Classification, Lec, Lab, Units), found 2 non-numeric columns.", 'raw' => $line];
                    continue;
                }
            } elseif ($n === 3) {
                $title = $cols[0];
                if (!is_numeric($cols[1]) && is_numeric($cols[2])) {
                    $classification = $cols[1] !== '' ? $cols[1] : $currentClassification;
                    $lecRaw = $cols[2];
                    $labRaw = '0';
                    $unitsRaw = $cols[2];
                } elseif (is_numeric($cols[1]) && is_numeric($cols[2])) {
                    $classification = $currentClassification;
                    $lecRaw = $cols[1];
                    $labRaw = '0';
                    $unitsRaw = $cols[2];
                } else {
                    $errors[] = ['line' => $ln, 'code' => 'INVALID_UNITS', 'message' => "Invalid credit units '{$cols[2]}' for '{$title}' (must be numeric > 0).", 'raw' => $line];
                    continue;
                }
            } else {
                $title = $cols[0];
                $classification = $n >= 5 ? ($cols[1] !== '' ? $cols[1] : $currentClassification) : $currentClassification;
                $lecRaw = $cols[$n - 3];
                $labRaw = $cols[$n - 2];
                $unitsRaw = $cols[$n - 1];
            }

            if ($title === '') {
                $errors[] = ['line' => $ln, 'code' => 'MISSING_TITLE', 'message' => 'Course/requirement title is empty.', 'raw' => $line];
                continue;
            }
            if (!is_numeric($unitsRaw) || (float)$unitsRaw <= 0) {
                $errors[] = ['line' => $ln, 'code' => 'INVALID_UNITS', 'message' => "Invalid credit units '{$unitsRaw}' for '{$title}' (must be > 0).", 'raw' => $line];
                continue;
            }
            if (!is_numeric($lecRaw) || !is_numeric($labRaw) || (float)$lecRaw < 0 || (float)$labRaw < 0) {
                $errors[] = ['line' => $ln, 'code' => 'INVALID_HOURS', 'message' => "Invalid Lec ('{$lecRaw}') or Lab ('{$labRaw}') hours for '{$title}'.", 'raw' => $line];
                continue;
            }

            $lec = (float)$lecRaw;
            $lab = (float)$labRaw;
            $units = (float)$unitsRaw;
            $catId = ched_normalize_cat_id($classification);
            $sec = in_array($catId, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : 'Technical';
            $currentClassification = $classification;

            $items[] = [
                'line' => $ln,
                'courseTitle' => $title,
                'courseClassification' => $classification,
                'categoryId' => $catId,
                'sectionGroup' => $sec,
                'minLecHours' => $lec,
                'minLabHours' => $lab,
                'minCreditUnits' => $units,
                'programCode' => $resolvedProg,
                'notes' => '',
                'sortOrder' => count($items) + 1,
            ];
        }
        return ched_finalize_validation($items, $errors, $warnings, $meta, $fmtName, count($lines));
    }

    // 3. CHED CMO PDF Text / Article V Table Parser
    $looksLikeTableLine = 0;
    foreach ($lines as $idx => $rawLine) {
        $ln = $idx + 1;
        $line = trim(preg_replace('/\s{2,}/', '   ', $rawLine));
        if ($line === '' || str_starts_with($line, '#')) continue;

        // Detect Section Headers (I. TECHNICAL COURSES / II. NON-TECHNICAL COURSES)
        if (preg_match('/^(?:I{1,3}|[12])[\.\)]\s*(NON-?\s*TECHNICAL|TECHNICAL)\s+COURSES?/i', $line, $sm)) {
            $currentSection = stripos($sm[1], 'NON') !== false ? 'Non-Technical' : 'Technical';
            continue;
        }
        // Detect Classification Headings (A. Mathematics, B. Physical Sciences, C. Basic Engineering, General Education, etc.)
        if (preg_match('/^([A-F][\.\)]\s+[A-Za-z][A-Za-z\s\/,&-]{2,65})$/', $line, $cm) && !preg_match('/\d+\s*$/', $line)) {
            $currentClassification = trim($cm[1]);
            continue;
        }
        if (preg_match('/^(General Education(?:\s+Courses)?|Mandated Courses|PE\s*(?:&|and)\s*NSTP|Common\s+(?:Computing|Business)[^0-9]{0,40}|Professional\s+(?:Core|Courses|Electives)[^0-9]{0,30}|Technical\s+Electives|Allied\s+Courses|Basic\s+Engineering[^0-9]{0,30})$/i', $line, $cm)) {
            $currentClassification = trim($cm[1]);
            $catTmp = ched_normalize_cat_id($currentClassification);
            $currentSection = in_array($catTmp, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : 'Technical';
            continue;
        }

        // Skip Subtotal / Total / Page Number / Article prose lines
        if (preg_match('/^(?:sub-?total|grand\s+total|total\b|page\s+\d+|article\s+[ivx]+|section\s+\d+)/i', $line)) {
            continue;
        }

        // Pattern A: 4-column CHED Course Outline row: "<Title>   <Lec>   <Lab>   <Units>" (optional trailing alpha prerequisite after 2+ spaces)
        if (preg_match('/^([A-Za-z][A-Za-z0-9\s\-\/\(\),&\.\':]{2,140})\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s{2,}[A-Za-z][A-Za-z0-9,\s\-\/]{1,40})?$/', $line, $rm)) {
            $looksLikeTableLine++;
            $title = trim($rm[1], " \t.-:");
            $lec = (float)$rm[2];
            $lab = (float)$rm[3];
            $units = (float)$rm[4];

            if ($units <= 0 || $units > 120) {
                $errors[] = ['line' => $ln, 'code' => 'INVALID_UNITS', 'message' => "Implausible unit value ({$units}) on '{$title}'.", 'raw' => $line];
                continue;
            }
            $catId = ched_normalize_cat_id($currentClassification . ' ' . $title);
            $sec = in_array($catId, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : $currentSection;

            $items[] = [
                'line' => $ln,
                'courseTitle' => $title,
                'courseClassification' => $currentClassification,
                'categoryId' => $catId,
                'sectionGroup' => $sec,
                'minLecHours' => $lec,
                'minLabHours' => $lab,
                'minCreditUnits' => $units,
                'programCode' => $resolvedProg,
                'notes' => 'Extracted from CHED CMO text',
                'sortOrder' => count($items) + 1,
            ];
            continue;
        }

        // Pattern B: 2-column CHED Summary-of-Minimum-Units row: "<Classification>   <Units> [units]"
        if (preg_match('/^((?:[A-F][\.\)]\s+)?[A-Za-z][A-Za-z\s\/,&\(\)\-]{3,95}?)\s{2,}(\d+(?:\.\d+)?)\s*(?:units?|u)?$/i', $line, $rm2)) {
            $looksLikeTableLine++;
            $label = trim($rm2[1], " \t.-:");
            $units = (float)$rm2[2];
            if ($units <= 0 || $units > 120) {
                $warnings[] = ['line' => $ln, 'code' => 'SKIPPED_SUMMARY_NUMBER', 'message' => "Skipped implausible summary number ({$units}) on '{$label}'.", 'raw' => $line];
                continue;
            }
            $catId = ched_normalize_cat_id($label);
            $sec = in_array($catId, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : $currentSection;
            $items[] = [
                'line' => $ln,
                'courseTitle' => $label . ' Minimum',
                'courseClassification' => $label,
                'categoryId' => $catId,
                'sectionGroup' => $sec,
                'minLecHours' => $units,
                'minLabHours' => 0.0,
                'minCreditUnits' => $units,
                'programCode' => $resolvedProg,
                'notes' => 'Extracted from CHED Summary Table',
                'sortOrder' => count($items) + 1,
            ];
            continue;
        }

        // Catch lines that look like broken course rows (end in a word/NaN where units should be)
        if (preg_match('/\s{2,}(?:N\/A|TBD|TBA|---|[A-Za-z]{1,4})\s*$/i', $line) && preg_match('/\d/', $line)) {
            $errors[] = ['line' => $ln, 'code' => 'MALFORMED_ROW', 'message' => 'Row looks like a CHED table entry with non-numeric units/hours.', 'raw' => $line];
        }
    }

    if (empty($items) && empty($errors)) {
        $errors[] = [
            'line' => 0,
            'code' => 'NO_BENCHMARKS_FOUND',
            'message' => 'Could not find any CHED course/unit rows. Ensure the PDF is text-selectable or paste rows formatted as: Course Title | Classification | Lec | Lab | Units.',
            'raw' => substr($trimmed, 0, 140),
        ];
    }

    return ched_finalize_validation($items, $errors, $warnings, $meta, 'ched_pdf_text', count($lines));
}

function ched_finalize_validation(array $items, array $errors, array $warnings, array $meta, string $format, int $totalLines): array {
    $deduped = [];
    $seen = [];
    $totalUnits = 0.0;

    foreach ($items as $it) {
        $ln = (int)($it['line'] ?? 0);
        $key = strtolower(trim($it['courseClassification']) . '|' . trim($it['courseTitle']));
        if (isset($seen[$key])) {
            $warnings[] = [
                'line' => $ln,
                'code' => 'DUPLICATE_ROW',
                'message' => "Duplicate benchmark '{$it['courseTitle']}' under '{$it['courseClassification']}' (kept first occurrence).",
                'raw' => $it['courseTitle'],
            ];
            continue;
        }
        $seen[$key] = true;

        // Sanity check: CHED Philippine credit formula (1 hr lec = 1u, 3 hrs lab = 1u)
        $lec = (float)$it['minLecHours'];
        $lab = (float)$it['minLabHours'];
        $units = (float)$it['minCreditUnits'];
        if (($lec > 0 || $lab > 0) && $units <= 12) {
            $expected = $lec + ($lab / 3.0);
            if (abs($expected - $units) > 0.51 && abs(($lec + $lab) - $units) > 0.51) {
                $warnings[] = [
                    'line' => $ln,
                    'code' => 'UNIT_FORMULA_MISMATCH',
                    'message' => "'{$it['courseTitle']}': Lec ({$lec}) + Lab/3 (" . round($lab / 3, 2) . ") = " . round($expected, 2) . "u, listed as {$units}u — verify against CMO.",
                    'raw' => "{$it['courseTitle']} ({$lec}/{$lab}/{$units})",
                ];
            }
        }

        $totalUnits += $units;
        unset($it['line']);
        $it['sortOrder'] = count($deduped) + 1;
        $deduped[] = $it;
    }

    $roundedTot = round($totalUnits, 2);
    $statedTotal = isset($meta['statedGrandTotal']) && $meta['statedGrandTotal'] !== null ? (float)$meta['statedGrandTotal'] : null;
    $totalCheck = null;
    if ($statedTotal !== null && !empty($deduped)) {
        $delta = round($roundedTot - $statedTotal, 2);
        $exactMatch = abs($delta) <= 0.5;
        $totalCheck = ['statedTotal' => $statedTotal, 'parsedTotal' => $roundedTot, 'delta' => $delta, 'exactMatch' => $exactMatch];
        if (!$exactMatch) {
            $warnings[] = [
                'line' => 0,
                'code' => 'TOTAL_MISMATCH',
                'message' => "Parsed total ({$roundedTot}u) differs from CHED printed Grand Total ({$statedTotal}u) by " . ($delta > 0 ? "+{$delta}" : "{$delta}") . "u. Check for missing rows or subtotals.",
                'raw' => '',
            ];
        }
    } elseif (!empty($deduped) && ($totalUnits < 70 || $totalUnits > 235)) {
        $warnings[] = [
            'line' => 0,
            'code' => 'IMPLAUSIBLE_TOTAL',
            'message' => "Total parsed minimum units (" . round($totalUnits, 1) . "u) is outside typical CHED undergraduate degree range (75u–230u). Check for missing pages or subtotal rows.",
            'raw' => '',
        ];
    }

    return [
        'ok' => !empty($deduped),
        'format' => $format,
        'metadata' => $meta,
        'items' => $deduped,
        'count' => count($deduped),
        'studentOutcomes' => $meta['studentOutcomes'] ?? [],
        'errors' => $errors,
        'warnings' => $warnings,
        'totalCheck' => $totalCheck,
        'stats' => [
            'totalLines' => $totalLines,
            'linesScanned' => $totalLines,
            'parsedCount' => count($deduped),
            'totalUnits' => $roundedTot,
            'totalMinUnits' => $roundedTot,
            'statedGrandTotal' => $statedTotal,
            'errorCount' => count($errors),
            'warningCount' => count($warnings),
        ],
    ];
}
