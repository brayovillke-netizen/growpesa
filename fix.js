const fs = require('fs');
const path = 'src/app/dashboard/page.tsx';

if (fs.existsSync(path)) {
  let content = fs.readFileSync(path, 'utf8');

  // 1. Remove the corrupted top block
  const badStart = content.indexOf("const fileName = ${'");
  if (badStart !== -1) {
    const goodStart = content.indexOf("const handleLogout = () => {");
    if (goodStart !== -1) {
      content = content.substring(0, badStart) + content.substring(goodStart);
      console.log('✅ Fixed the top corruption.');
    }
  }

  // 2. Remove the corrupted bottom block
  const badEnd = content.indexOf("}}{user.phone}-{Date.now()}.{fileExt};");
  if (badEnd !== -1) {
    content = content.substring(0, badEnd);
    // Re-add the clean closing tags for the component
    content += "\n    </div>\n  );\n}\n"; 
    console.log('✅ Fixed the bottom corruption.');
  }

  // 3. Ensure the fileName uses safe string concatenation
  content = content.replace(
    "const fileName = `${user.phone}-${Date.now()}.${fileExt}`;",
    "const fileName = user.phone + '-' + Date.now() + '.' + fileExt;"
  );

  fs.writeFileSync(path, content);
  console.log('🚀 File successfully repaired! You can now push.');
} else {
  console.log('❌ Error: Could not find src/app/dashboard/page.tsx');
}