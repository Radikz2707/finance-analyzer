import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

const { sheet_to_json } = XLSX.utils;

console.log('=== Анализ Excel файла портфеля ===\n');

try {
  const filePath = 'C:/Users/Радик/Documents/Бухгалтерия Радика/Отчет/Данные новые.xlsx';
  console.log(`📂 Чтение файла: ${filePath}`);
  
  const dataBuffer = readFileSync(filePath);
  const wb = XLSX.read(dataBuffer);
  
  console.log(`\n📊 Найдено листов: ${wb.SheetNames.length}`);
  wb.SheetNames.forEach(name => {
    console.log(`   - ${name}`);
  });
  
  // Проверяем каждый лист на наличие данных
  console.log('\n=== Структура листа "Сводная таблица" ===');
  
  const sheetName = 'Сводная таблица';
  if (wb.SheetNames.includes(sheetName)) {
    const sheet = wb.Sheets[sheetName];
    const jsonData = sheet_to_json(sheet);
    
    console.log(`\nКоличество строк: ${jsonData.length}`);
    console.log('\n=== Первые 10 строк данных ===');
    
    // Отобразим ключевые поля
    const headers = Object.keys(jsonData[0]);
    console.log('Заголовки:', headers.join(', '));
    
    jsonData.slice(0, 10).forEach((row, idx) => {
      console.log(`\nСтрока ${idx + 1}:`);
      headers.forEach(h => {
        const val = row[h] !== undefined ? String(row[h]) : '<undefined>';
        console.log(`  ${h}: ${val}`);
      });
    });
    
    // Суммарная стоимость портфеля по данным Excel
    let totalExcelValue = 0;
    let totalQuantity = 0;
    
    jsonData.forEach(row => {
      const quantityStr = row['Кол-во'] || row['Quantity'] || '0';
      const priceStr = row['Цена'] || row['Price'] || '0';
      
      if (quantityStr && priceStr) {
        const qty = parseFloat(quantityStr);
        const price = parseFloat(priceStr);
        if (!isNaN(qty) && !isNaN(price)) {
          totalQuantity += qty;
          totalExcelValue += qty * price;
        }
      }
    });
    
    console.log('\n=== Итого по Excel ===');
    console.log(`Суммарная стоимость: ${totalExcelValue.toFixed(2)} ₽`);
    console.log(`Общее кол-во акций: ${totalQuantity}`);
    
  } else {
    console.log(`⚠️ Лист "${sheetName}" не найден!`);
    // Список доступных листов
    console.log('Доступные листы:', wb.SheetNames.join(', '));
  }
  
} catch (error) {
  console.error('❌ Ошибка при чтении файла:', error.message);
}

console.log('\n=== Конец анализа ===');
