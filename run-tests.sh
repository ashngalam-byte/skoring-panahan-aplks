#!/bin/bash

# Test Script untuk Fitur Unduh PDF
# ArrowScore Application

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  🎯 ArrowScore - PDF Feature Test Suite"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

PASS_COUNT=0
FAIL_COUNT=0

# Function to print test result
test_result() {
    if [ $1 -eq 0 ]; then
        echo "  ✅ $2"
        ((PASS_COUNT++))
    else
        echo "  ❌ $2"
        ((FAIL_COUNT++))
    fi
}

echo "📋 Test 1: File Structure"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Test 1.1: Check if button exists in HTML
grep -q "btn-download-pdf-backup" index.html
test_result $? "Tombol PDF ada di index.html"

# Test 1.2: Check jsPDF library
grep -q "jspdf.*min.js" index.html
test_result $? "Library jsPDF dimuat"

# Test 1.3: Check autotable plugin
grep -q "jspdf.*autotable" index.html
test_result $? "Library jspdf-autotable dimuat"

# Test 1.4: Check function exists
grep -q "handleDownloadPDF" assets/js/backup.js
test_result $? "Fungsi handleDownloadPDF() ada"

# Test 1.5: Check event listener
grep -q "btn-download-pdf-backup.*addEventListener" assets/js/backup.js
test_result $? "Event listener terpasang"

echo ""
echo "🔧 Test 2: JavaScript Syntax"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Test 2.1: Check JS syntax
node --check assets/js/backup.js 2>/dev/null
test_result $? "Syntax JavaScript valid"

echo ""
echo "💾 Test 3: Database"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Test 3.1: Check database file exists
[ -f "storage/archery_scoring.sqlite" ]
test_result $? "File database ada"

# Test 3.2: Check athletes table
ATHLETE_COUNT=$(sqlite3 storage/archery_scoring.sqlite "SELECT COUNT(*) FROM athletes;" 2>/dev/null)
[ "$ATHLETE_COUNT" -gt 0 ]
test_result $? "Tabel athletes berisi data ($ATHLETE_COUNT records)"

# Test 3.3: Check training_sessions table
SESSION_COUNT=$(sqlite3 storage/archery_scoring.sqlite "SELECT COUNT(*) FROM training_sessions;" 2>/dev/null)
[ "$SESSION_COUNT" -gt 0 ]
test_result $? "Tabel training_sessions berisi data ($SESSION_COUNT records)"

echo ""
echo "🌐 Test 4: API Backend"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Test 4.1: Check if server is running
SERVER_RUNNING=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8080 2>/dev/null)
if [ "$SERVER_RUNNING" == "200" ] || [ "$SERVER_RUNNING" == "302" ]; then
    test_result 0 "Server berjalan di localhost:8080"
    
    # Test 4.2: Check API endpoint
    API_RESPONSE=$(curl -s http://localhost:8080/api/backup.php?format=json)
    echo "$API_RESPONSE" | grep -q '"ok":true'
    test_result $? "API /api/backup.php merespons dengan benar"
    
    # Test 4.3: Check API data structure
    echo "$API_RESPONSE" | grep -q '"athletes"'
    test_result $? "API mengembalikan data athletes"
    
    echo "$API_RESPONSE" | grep -q '"training_sessions"'
    test_result $? "API mengembalikan data training_sessions"
else
    test_result 1 "Server tidak berjalan (jalankan: php -S localhost:8080)"
fi

echo ""
echo "📄 Test 5: HTML Content"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Test 5.1: Check PDF description in notes
grep -q "Unduh PDF.*berisi ringkasan" index.html
test_result $? "Deskripsi fitur PDF ada di backup notes"

# Test 5.2: Check test page exists
[ -f "test-pdf.html" ]
test_result $? "File test-pdf.html ada"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  📊 Test Summary"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "  ✅ Passed: $PASS_COUNT"
echo "  ❌ Failed: $FAIL_COUNT"
echo "  📈 Total:  $((PASS_COUNT + FAIL_COUNT))"
echo ""

if [ $FAIL_COUNT -eq 0 ]; then
    echo "  🎉 ALL TESTS PASSED!"
    echo ""
    echo "  ℹ️  Next Steps:"
    echo "     1. Buka browser: http://localhost:8080/test-pdf.html"
    echo "     2. Klik tombol 'Generate PDF Test'"
    echo "     3. Verifikasi PDF terunduh dengan benar"
    echo ""
    exit 0
else
    echo "  ⚠️  SOME TESTS FAILED"
    echo ""
    exit 1
fi
