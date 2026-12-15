/** 空值清除筛选，四位数字保留开头的零。 */
export function validPhoneSearch(value?: string): boolean {
  return !value || /^(?:[0-9]{4}|[0-9]{11})$/.test(value);
}
