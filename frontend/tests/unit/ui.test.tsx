import { afterEach,describe,expect,it } from 'vitest';
import { cleanup,render,screen } from '@testing-library/react';
import { Badge,Table } from '../../app/ui';

afterEach(cleanup);
describe('workspace display',()=>{
  it('renders readable state text',()=>{
    render(<Badge value="manager_pending"/>);
    expect(screen.getByText('manager pending')).toBeTruthy();
  });
  it('renders both a populated table and an empty message',()=>{
    const {rerender}=render(<Table headers={['Employee']} rows={[[<strong key="r">Riley Morgan</strong>]]} empty="No records."/>);
    expect(screen.getByRole('columnheader',{name:'Employee'})).toBeTruthy();
    expect(screen.getByRole('cell',{name:'Riley Morgan'})).toBeTruthy();
    rerender(<Table headers={['Employee']} rows={[]} empty="No records."/>);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('No records.')).toBeTruthy();
  });
});

